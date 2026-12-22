"""Turn a reel.json into exact render data for one language (all numbers computed here).

Usage (as a module): build(reel, lang, timings, cfg) -> dict for template/reel.html
"""
import copy
import re

import electro as E

ON_THRESHOLD = 0.5e-3  # an LED/bulb is drawn lit above 0.5 mA


def all_components(v):
    if v.get("type") == "circuit":
        yield v["battery"]
        yield from v.get("top", [])
        for b in v.get("branches", []):
            yield from b
    elif v.get("type") == "component":
        yield v["component"]
    elif v.get("type") == "parts":
        for p in v.get("parts", []):
            yield p.get("component", p)
    elif v.get("type") == "compare":
        for side in ("left", "right"):
            if v[side].get("component"):
                yield v[side]["component"]


def resolve_component(c):
    if c["kind"] == "resistor":
        c["_bands"] = E.resistor_bands(float(c["ohms"]), c.get("tolerance", 5))
    if c["kind"] == "multimeter" and (c.get("test") or {}).get("ohms"):
        c["test"]["_bands"] = E.resistor_bands(float(c["test"]["ohms"]), c["test"].get("tolerance", 5))
    if c["kind"] in ("led", "bulb", "buzzer") and "on" in c:
        c["_on"] = bool(c["on"])
    if c["kind"] == "led" and c.get("level") is not None:
        c["_level"] = float(c["level"])  # set brightness by hand (e.g. a PWM duty cycle), 0..1
    if c["kind"] == "breadboard" and c.get("parts"):
        for it in c["parts"]:
            if it["kind"] == "resistor":
                it["_bands"] = E.resistor_bands(float(it["ohms"]), it.get("tolerance", 5))
        circ, errs = E.breadboard_series(c)
        sol = E.solve_circuit(circ) if circ and not errs else {}
        for it in c["parts"]:
            if it["kind"] == "led":
                I = (sol.get("comp", {}).get(it["id"], {}).get("I") or 0) if not sol.get("short_circuit") else 0
                it["_on"] = bool(it["on"]) if "on" in it else I > ON_THRESHOLD


def comp_value_text(c):
    k = c["kind"]
    if k in ("resistor", "potentiometer"):
        return E.fmt_si(float(c["ohms"]), "Ω")
    if k in ("battery", "buzzer"):
        return f"{c['volts']:g} V"
    if k == "capacitor":
        return c.get("label", "")
    if k in ("led", "diode"):
        return c.get("part") or (f"{c.get('color', '').capitalize()} LED" if k == "led" else "Diode")
    return c.get("name", k.capitalize())


def resolve_circuit(v):
    sol = E.solve_circuit(v)
    if sol.get("unknown") or sol.get("short_circuit"):
        v["_solution"] = {"I": 0, "branch_I": []}
    else:
        v["_solution"] = {"I": sol["I"], "branch_I": sol.get("branch_I", [])}
    for c in all_components(v):
        st = sol.get("comp", {}).get(c.get("id"), {})
        if c["kind"] in ("led", "bulb", "buzzer"):
            c["_on"] = (st.get("I") or 0) > ON_THRESHOLD if "on" not in c else bool(c["on"])
        if c["kind"] == "led" and c.get("_on") and st.get("I") is not None:
            c["_level"] = min(1.0, (st.get("I") or 0) / float(c.get("imax", 0.02)))
    byid = {c.get("id"): c for c in all_components(v)}
    if sol.get("unknown") or sol.get("short_circuit"):
        for l in v.get("labels", []):
            l["_text"] = l.get("text") or (comp_value_text(byid[l["target"]]) if l["target"] in byid else "")
        return sol
    for l in v.get("labels", []):
        show = l.get("show", "text")
        if show == "text":
            l["_text"] = l["text"]
        elif show == "value":
            l["_text"] = comp_value_text(byid[l["target"]]) if l["target"] in byid else l.get("text", "")
        elif show == "current":
            I = sol["I"] if l["target"] in ("current", "battery") else sol["comp"][l["target"]]["I"]
            l["_text"] = (l.get("prefix", "I = ")) + E.fmt_si(I, "A", 2 if I < 0.1 else 3)
        elif show == "voltage":
            Vv = sol["V"] if l["target"] == "battery" else sol["comp"][l["target"]]["V"]
            l["_text"] = (l.get("prefix", "")) + E.fmt_si(Vv, "V", 3)
    return sol


def tokens_for(formula, syms):
    syms = sorted(syms, key=len, reverse=True)
    pat = re.compile("|".join(re.escape(s) for s in syms)) if syms else None
    out, i, f = [], 0, formula.replace("*", "×").replace("/", "÷").replace("-", "−")
    for m in (pat.finditer(f) if pat else []):
        if m.start() > i:
            out.append({"text": f[i:m.start()].strip()})
        out.append({"text": m.group(0), "chip": True})
        i = m.end()
    if i < len(f):
        out.append({"text": f[i:].strip()})
    return [t for t in out if t["text"]]


def resolve_equation(v):
    syms = [x["sym"] for x in v.get("vars", [])]
    v["_tokens"] = tokens_for(v["formula"], syms)
    ex = v.get("example")
    if ex:
        lhs, rhs = v["formula"].split("=")
        target_side = rhs if lhs.strip() == ex["find"] else None
        if target_side is None:
            target_side = rhs
        sub = target_side.replace("*", "×").replace("/", "÷").replace("-", "−")
        for s in sorted(ex["given"], key=len, reverse=True):
            sub = re.sub(rf"(?<![A-Za-z_]){re.escape(s)}(?![A-Za-z_0-9])", ex["given"][s], sub)
        v["_example"] = {"substitution": f"{ex['find']} = {sub.strip()}", "find": ex["find"],
                         "answer": ex["answer"], "answer_at": ex.get("answer_at")}


def resolve_visual(v):
    if not v:
        return v
    for c in all_components(v):
        resolve_component(c)
    t = v["type"]
    if t == "circuit":
        resolve_circuit(v)
    elif t == "equation":
        resolve_equation(v)
    elif t == "component":
        c = v["component"]
        for l in v.get("labels", []):
            if l.get("show") == "band":
                i = int(re.sub(r"\D", "", l["anchor"])) - 1
                l["text"] = E.band_label(c["_bands"], i)
            elif l.get("show") == "value":
                l["text"] = comp_value_text(c)
    return v


def build(reel, lang, timings, cfg):
    reel = copy.deepcopy(reel)
    acc = cfg["accounts"][lang]
    scenes = []
    for i, s in enumerate(reel["scenes"]):
        vis = resolve_visual(s.get("visual"))
        tag = s.get("tag") or reel.get("tag") or f"CHAPTER {int(reel.get('chapter', 0)):02d}"
        scenes.append({"tag": tag, "heading": s.get("heading", ""), "visual": vis, "lines": s[lang],
                       "highlight": s.get("highlight"), "timing": timings["scenes"][i]})
    th = copy.deepcopy(reel.get("thumbnail", {}))
    th["visual"] = resolve_visual(th.get("visual"))
    th.setdefault("tag", reel.get("tag") or f"CHAPTER {int(reel.get('chapter', 0)):02d}")
    return {"lang": lang, "handle": acc["handle"], "total": timings["total"], "scenes": scenes, "thumbnail": th}


def thumb_data(reel, reel_dir=None):
    """Data for template/thumbnail.html: chapter badge, tag, two-part title, subtitle, hero part(s) or photo."""
    th = copy.deepcopy(reel.get("thumbnail", {}))
    hero = th.get("hero") or []
    hero = hero if isinstance(hero, list) else [hero]
    for c in hero:
        resolve_component(c)
    out = {"chapter": reel.get("chapter", ""), "tag": th.get("tag", "The basics"), "pre": th.get("pre", ""),
           "title": th.get("title", ""), "subtitle": th.get("subtitle", ""), "hero": hero}
    if th.get("image") and reel_dir is not None:
        from pathlib import Path
        img = Path(reel_dir) / th["image"]
        if img.exists():
            out["image"] = img.resolve().as_uri()
    root = __import__("pathlib").Path(__file__).resolve().parent.parent
    if (root / "template" / "logo.png").exists():
        out["logo"] = "logo.png"
    return out
