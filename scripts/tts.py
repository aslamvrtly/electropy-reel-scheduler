"""Voiceover with Gemini TTS -> out/<lang>/voice.wav + out/<lang>/timings.json

Usage: python scripts/tts.py reels/<dir> <en|ml> [--dry]
--dry makes a silent track sized to the text (local tests, no API call).
Timings: scene and line start/end, found from the pauses in the generated audio.
"""
import base64, json, os, re, subprocess, sys, time, wave
from pathlib import Path

import requests

ROOT = Path(__file__).resolve().parent.parent
LEAD, TAIL = 0.45, 1.4
RATE = 24000
TAG_RE = re.compile(r"<[^>]+>")


def cfg():
    return json.loads((ROOT / "config.json").read_text(encoding="utf-8"))


def director_notes():
    t = (ROOT / "style" / "voice.md").read_text(encoding="utf-8")
    return t.split("--- TTS DIRECTOR NOTES ---", 1)[1].strip()


class NoAudio(RuntimeError):
    pass


def short_style(text):
    """One-line direction, used when a take with the full notes came out far too long (notes read aloud)."""
    if re.search(r"[\u0d00-\u0d7f]", text):
        return ""   # Malayalam: even a one-line English direction got read aloud, so send the bare transcript
    return "Read aloud, word for word, as a warm, friendly electronics teacher with a clear Indian English accent:"


def gemini_tts(text, voice, model, key, short=False):
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
    if short:
        prompt = (short_style(text) + "\n\n" + text) if short_style(text) else text
    else:
        prompt = ("STYLE NOTES (for how to speak; never read these aloud):\n" + director_notes() +
                  "\n\nNow speak ONLY the transcript below, word for word, starting with its first word. "
                  "Do not say anything from the style notes.\n\nTRANSCRIPT:\n" + text)
    body = {"contents": [{"parts": [{"text": prompt}]}],
            "generationConfig": {"responseModalities": ["AUDIO"],
                                 "speechConfig": {"voiceConfig": {"prebuiltVoiceConfig": {"voiceName": voice}}}}}
    last = None
    for attempt in range(6):
        r = requests.post(url, headers={"x-goog-api-key": key}, json=body, timeout=300)
        if r.status_code == 429 and "quota" in r.text.lower():
            r.raise_for_status()                                       # daily quota: let the caller try the next model
        if r.status_code in (429, 500, 503):
            last = f"{r.status_code} {r.text[:200]}"
            wait = 30 * (attempt + 1); print(f"Gemini TTS {r.status_code}, retry in {wait}s"); time.sleep(wait); continue
        r.raise_for_status()
        cand = (r.json().get("candidates") or [{}])[0]
        for part in (cand.get("content") or {}).get("parts", []):
            if "inlineData" in part:
                return base64.b64decode(part["inlineData"]["data"])
        raise NoAudio(f"Gemini TTS returned no audio (finishReason {cand.get('finishReason')})")
    raise RuntimeError(f"Gemini TTS failed after retries: {last}")


def silences(path, noise="-34dB", d=0.12):
    out = subprocess.run(["ffmpeg", "-hide_banner", "-i", str(path), "-af", f"silencedetect=noise={noise}:d={d}",
                          "-f", "null", "-"], capture_output=True, text=True).stderr
    s = [float(x) for x in re.findall(r"silence_start: ([\d.]+)", out)]
    e = [float(x) for x in re.findall(r"silence_end: ([\d.]+)", out)]
    return list(zip(s, e))


def weight(line):
    t = TAG_RE.sub("", line)
    return max(1, len(re.sub(r"\s+", " ", t).strip())) + 6 * len(TAG_RE.findall(line))


def place(boundaries_expected, pauses, lo, hi, window):
    """Snap each expected boundary to the best pause near it (longer and closer wins)."""
    out, used = [], set()
    for exp in boundaries_expected:
        best, score = None, None
        for k, (a, b) in enumerate(pauses):
            mid = (a + b) / 2
            if k in used or not (lo < mid < hi) or abs(mid - exp) > window:
                continue
            sc = (b - a) * 2 - abs(mid - exp) / window
            if score is None or sc > score:
                best, score = k, sc
        if best is None:
            out.append(exp)
        else:
            used.add(best); a, b = pauses[best]; out.append((a + b) / 2)
    # keep order and minimum spacing
    for i in range(1, len(out)):
        out[i] = max(out[i], out[i - 1] + 0.3)
    return out


def main():
    reel_dir, lang = Path(sys.argv[1]), sys.argv[2]
    dry = "--dry" in sys.argv
    c = cfg(); reel = json.loads((reel_dir / "reel.json").read_text(encoding="utf-8"))
    scenes = [s[lang] for s in reel["scenes"]]
    text = "\n\n".join("\n".join(lines) for lines in scenes)
    out = reel_dir / "out" / lang; out.mkdir(parents=True, exist_ok=True)
    if dry:
        n = sum(weight(l) for ls in scenes for l in ls)
        pcm = b"\x00\x00" * int(n * (0.062 if lang == "en" else 0.07) * RATE)
    else:
        from models import candidates
        # expected speech length from the script; a take far longer (instructions read aloud, repeats)
        # or far shorter (lines skipped) is re-recorded
        n = sum(weight(l) for ls in scenes for l in ls)
        expect = n * (0.062 if lang == "en" else 0.07)
        pcm, last, short = None, None, False
        for m in candidates("tts", c["voice"].get("tts_model")):
            try:
                for take in range(3):
                    got = gemini_tts(text, c["voice"]["speaker"], m, os.environ["GEMINI_API_KEY"], short=short)
                    secs = len(got) / 2 / RATE
                    print(f"TTS model {m}, take {take + 1}{' (short style prompt)' if short else ''}: {secs:.1f}s (script suggests about {expect:.0f}s)")
                    # without the style notes in the prompt nothing extra can be read aloud, so allow a slower take
                    # (the Gemini audio check still compares every word); otherwise retries burn the free daily quota
                    if 0.6 * expect <= secs <= (1.55 if short else 1.35) * expect:
                        pcm = got; break
                    last = f"take {take + 1} was {secs:.0f}s for a script of about {expect:.0f}s"
                    if secs > 1.8 * expect:
                        short = True   # the style notes were read aloud: retry with a one-line direction
                if pcm is not None:
                    break
            except requests.HTTPError as e:
                last = f"{m}: {e} {e.response.text[:300] if e.response is not None else ''}"; print("TTS model refused:", last)
            except NoAudio as e:
                last = f"{m}: {e}"; print("TTS model gave no audio:", last)
        if pcm is None:
            raise RuntimeError(f"no usable voice take: {last}")
    raw = out / "voice_raw.wav"
    with wave.open(str(raw), "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(RATE); w.writeframes(pcm)
    vlen = len(pcm) / 2 / RATE
    pauses = [] if dry else [(a, b) for a, b in silences(raw) if 0.2 < a < vlen - 0.2]

    # expected positions by text weight, then snapped to real pauses
    sw = [sum(weight(l) for l in ls) for ls in scenes]; tot = sum(sw)
    exp_scene, acc = [], 0
    for x in sw[:-1]:
        acc += x; exp_scene.append(vlen * acc / tot)
    cuts = place(exp_scene, pauses, 0, vlen, 2.5) if pauses else exp_scene
    edges = [0.0] + cuts + [vlen]
    timings = []
    for i, ls in enumerate(scenes):
        a, b = edges[i], edges[i + 1]
        lw = [weight(l) for l in ls]; lt = sum(lw); e, acc = [], 0
        for x in lw[:-1]:
            acc += x; e.append(a + (b - a) * acc / lt)
        lc = place(e, pauses, a + 0.15, b - 0.15, 0.9) if pauses else e
        le = [a] + lc + [b]
        timings.append({"start": round(LEAD + a, 3), "end": round(LEAD + b, 3),
                        "lines": [{"start": round(LEAD + le[k], 3), "end": round(LEAD + le[k + 1], 3)} for k in range(len(ls))]})
    timings[0]["start"] = 0.0
    total = round(LEAD + vlen + TAIL, 3)
    timings[-1]["end"] = total
    pad = lambda s: b"\x00\x00" * int(s * RATE)  # noqa: E731
    with wave.open(str(out / "voice.wav"), "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(RATE); w.writeframes(pad(LEAD) + pcm + pad(TAIL))
    raw.unlink()
    (out / "timings.json").write_text(json.dumps({"total": total, "scenes": timings}, indent=1))
    print(f"[{lang}] voice {vlen:.1f}s, total {total:.1f}s, {len(scenes)} scenes, {len(pauses)} pauses")


if __name__ == "__main__":
    main()
