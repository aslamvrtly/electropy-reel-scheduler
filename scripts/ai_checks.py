"""Layers 4 and 5: independent checks by Gemini (free tier), run in GitHub Actions.

  python scripts/ai_checks.py review reels/<dir>        -> checks/ai_review.json
  python scripts/ai_checks.py audio  reels/<dir> <lang> -> checks/audio_<lang>.json

A check passes only if Gemini returns verdict "pass" with no "error" issues. If the API cannot be
reached, the check FAILS (the reel is held), because an unchecked reel must not be posted.
"""
import base64, json, os, re, sys, time
from pathlib import Path

import requests

sys.path.insert(0, str(Path(__file__).resolve().parent))
from prepare import resolve_visual  # noqa: E402
from verify import screen_texts  # noqa: E402
import electro as E  # noqa: E402
from models import candidates  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
SCHEMA = {"type": "OBJECT", "properties": {
    "verdict": {"type": "STRING", "enum": ["pass", "fail"]},
    "issues": {"type": "ARRAY", "items": {"type": "OBJECT", "properties": {
        "severity": {"type": "STRING", "enum": ["error", "warning"]},
        "where": {"type": "STRING"}, "problem": {"type": "STRING"}, "fix": {"type": "STRING"}},
        "required": ["severity", "where", "problem"]}}},
    "required": ["verdict", "issues"]}


def gemini(parts, model, key, temperature=0.0):
    """model may be a list: each is tried in turn; a refused/unknown model (400/403/404) moves to the next."""
    last = None
    for m in (model if isinstance(model, list) else [model]):
        try:
            out = _gemini_one(parts, m, key, temperature)
            print("Gemini review model used:", m)
            return out
        except _Refused as e:
            print(f"model {m} refused: {e}"); last = e
    raise RuntimeError(f"no Gemini model accepted the request: {last}")


class _Refused(Exception):
    pass


def _gemini_one(parts, model, key, temperature):
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
    body = {"contents": [{"parts": parts}],
            "generationConfig": {"temperature": temperature, "responseMimeType": "application/json",
                                 "responseSchema": SCHEMA}}
    last = None
    for attempt in range(6):
        try:
            r = requests.post(url, headers={"x-goog-api-key": key}, json=body, timeout=300)
        except requests.RequestException as e:
            last = str(e); time.sleep(20); continue
        if r.status_code == 429 and ("quota" in r.text.lower() or attempt >= 1):
            raise _Refused(f"429 quota used up for {model}")          # daily free quota: try the next model
        if r.status_code in (429, 500, 503):
            last = f"{r.status_code} {r.text[:200]}"
            if attempt >= 2:
                raise _Refused(f"{model} busy: {last}")              # overloaded: try the next model
            time.sleep(20 * (attempt + 1)); continue
        if r.status_code in (400, 403, 404):
            raise _Refused(f"{r.status_code} {r.text[:300]}")
        r.raise_for_status()
        txt = "".join(p.get("text", "") for p in r.json()["candidates"][0]["content"]["parts"])
        return json.loads(txt)
    raise RuntimeError(f"Gemini unavailable: {last}")


def summary(reel):
    """A plain description of everything the viewer will see and hear, with computed values."""
    out = []
    for i, s in enumerate(reel["scenes"]):
        v = resolve_visual(json.loads(json.dumps(s.get("visual")))) if s.get("visual") else None
        out.append(f"--- Scene {i + 1}: heading '{s.get('heading')}' | backed by facts {s.get('facts', [])}")
        if v:
            t = v["type"]
            desc = {"type": t}
            if t == "circuit":
                sol = E.solve_circuit(v)
                desc["circuit"] = {"battery_V": v["battery"]["volts"],
                                   "series_top": [(c["kind"], c.get("ohms") or c.get("vf") or "") for c in v.get("top", [])],
                                   "branches": [[(c["kind"], c.get("ohms") or c.get("vf") or "", "reversed" if c.get("reversed") else "") for c in b] for b in v.get("branches", [])],
                                   "computed_current_A": sol.get("I"), "short": sol.get("short_circuit", False),
                                   "labels": [l.get("_text") for l in v.get("labels", [])],
                                   # mirrors template/reel.html: dots are drawn only on loops that carry current
                                   "drawn": ("conventional current shown as yellow dots flowing out of the + terminal"
                                             + (f", starting at voice line {v['current_at'] + 1}" if v.get("current_at") is not None else ""))
                                   if (sol.get("I") or 0) > 0 and not sol.get("short_circuit")
                                   else "no current flows, so no current dots are drawn (wires and parts only)"}
            elif t == "equation":
                desc["formula"] = v["formula"]; desc["variables"] = v.get("vars")
                desc["example"] = v.get("_example")
            elif t == "component":
                c = v["component"]; desc["component"] = {k: x for k, x in c.items() if not k.startswith("_") or k == "_bands"}
                desc["labels"] = [l.get("text") for l in v.get("labels", [])]
                desc["shows_schematic_symbol"] = v.get("symbol", True)
            elif t == "parts":
                desc["parts"] = [{k: x for k, x in (p.get("component") or p).items() if not k.startswith("_") or k == "_bands"} for p in v["parts"]]
            elif t == "compare":
                desc["left"] = {k: v["left"].get(k) for k in ("title", "points")}
                desc["right"] = {k: v["right"].get(k) for k in ("title", "points")}
            else:
                desc.update({k: x for k, x in v.items() if k in ("text", "next")})
            out.append("On screen: " + json.dumps(desc, ensure_ascii=False, default=str))
        out.append("English voice: " + " / ".join(s["en"]))
        out.append("Malayalam voice: " + " / ".join(s["ml"]))
    return "\n".join(out)


REVIEW_PROMPT = """You are a strict electronics fact-checker and Malayalam/English editor for an educational
reel series that teaches electronics from zero. Your job is to find ANY statement that is false, misleading,
unsafe or not supported. Check:
1. Every technical claim (voice and on-screen): physics, component behaviour, polarity, pin names,
   abbreviations and their expansions, symbols, units, formulas, numbers, typical values, safety.
2. Worked examples: recompute them. Rounding words like "about" must be honest.
3. The schematic/drawing descriptions: correct polarity, current direction, correct component for the job.
4. The Malayalam voice must say the same thing as the English voice (no added, dropped or changed claims,
   numbers or terms; English technical terms kept in English). Flag Malayalam that is grammatically wrong
   or sounds unnatural enough to confuse a learner.
5. Claims must be supported by the fact sheet. Anything stated that the fact sheet does not support is an error.
   The reels are told as short stories: clearly hypothetical scenes addressed to the viewer ("imagine...",
   "you plug in...") are allowed and are not claims, but what happens in them (the physics, values, outcome)
   must be backed by the fact sheet. Invented real events, people, quotes or results are errors.
6. Anything about mains voltage must include a safety warning.
Use severity "error" for anything false, unsupported, unsafe, or a mismatch between languages;
"warning" for style only. verdict = "fail" if there is any error.

Chapter topic: {topic}

FACT SHEET:
{facts}

REEL:
{reel}
"""

AUDIO_PROMPT = """You are checking a generated voiceover against its script. Language: {language}.
Listen to the whole audio carefully and compare it with the script below, line by line.
Report as "error":
- any word, number, unit or technical term that is spoken differently from the script
  (e.g. "0.02" read as "0.2" or "two", "mA" read as "meter", a wrong colour, a wrong value);
- any skipped or added sentence or phrase that changes the meaning;
- any angle-bracket tag (like <short pause>) read aloud as words;
- an English technical term pronounced so badly that a learner would not recognise it.
Report as "warning": small pacing or accent issues. verdict = "fail" if there is any error.

SCRIPT:
{script}
"""


def cfg():
    return json.loads((ROOT / "config.json").read_text(encoding="utf-8"))


def save(reel_dir, name, data):
    d = Path(reel_dir) / "checks"; d.mkdir(exist_ok=True)
    (d / name).write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")


def result(res):
    errors = [i for i in res.get("issues", []) if i.get("severity") == "error"]
    res["ok"] = res.get("verdict") == "pass" and not errors
    return res


def review(reel_dir):
    reel = json.loads((Path(reel_dir) / "reel.json").read_text(encoding="utf-8"))
    facts = "\n".join(f"[{f['id']}] {f['claim']} (sources: {', '.join(f['sources'])})" for f in reel["fact_sheet"])
    prompt = REVIEW_PROMPT.format(topic=reel["topic"], facts=facts, reel=summary(reel))
    try:
        model = candidates("review", cfg()["checks"].get("review_model"))
        res = result(gemini([{"text": prompt}], model, os.environ["GEMINI_API_KEY"]))
    except Exception as e:
        res = {"ok": False, "verdict": "fail", "issues": [{"severity": "error", "where": "ai review", "problem": f"could not run: {e}"}]}
    res["model"] = locals().get("model")
    save(reel_dir, "ai_review.json", res)
    print("AI review:", "PASS" if res["ok"] else "FAIL", json.dumps(res.get("issues", []), ensure_ascii=False)[:1500])
    return res


def _twice(fn):
    res = fn()
    if not res["ok"] and any("could not run" in i.get("problem", "") for i in res.get("issues", [])):
        print("check could not run; trying again in 90 s"); time.sleep(90); res = fn()
    return res


def audio(reel_dir, lang):
    reel = json.loads((Path(reel_dir) / "reel.json").read_text(encoding="utf-8"))
    script = "\n".join(f"{i + 1}.{j + 1} {l}" for i, s in enumerate(reel["scenes"]) for j, l in enumerate(s[lang]))
    wav = (Path(reel_dir) / "out" / lang / "voice.wav").read_bytes()
    language = cfg()["accounts"][lang]["language"]
    model = None
    parts = [{"text": AUDIO_PROMPT.format(language=language, script=script)},
             {"inlineData": {"mimeType": "audio/wav", "data": base64.b64encode(wav).decode()}}]
    try:
        model = candidates("review", cfg()["checks"].get("review_model"))
        res = result(gemini(parts, model, os.environ["GEMINI_API_KEY"]))
    except Exception as e:
        res = {"ok": False, "verdict": "fail", "issues": [{"severity": "error", "where": "audio check", "problem": f"could not run: {e}"}]}
    res["model"] = locals().get("model")
    save(reel_dir, f"audio_{lang}.json", res)
    print(f"Audio check [{lang}]:", "PASS" if res["ok"] else "FAIL", json.dumps(res.get("issues", []), ensure_ascii=False)[:1500])
    return res


if __name__ == "__main__":
    cmd = sys.argv[1]
    r = _twice(lambda: review(sys.argv[2])) if cmd == "review" else _twice(lambda: audio(sys.argv[2], sys.argv[3]))
    sys.exit(0 if r["ok"] else 1)
