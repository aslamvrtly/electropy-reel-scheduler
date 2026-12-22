"""Layer 3 fact checks, done by code (no AI). Usage: python scripts/verify.py reels/<dir> [--no-review]

Fails (exit 1) on anything that could put a false or unverified statement on screen or in the voice:
  * every number said, shown or captioned must come from the fact sheet, a component value, the circuit
    solver or the equation solver (within 1 %); English and Malayalam must say the same numbers per scene
  * equations: known law or flagged, units balance, quantity/unit pairs correct, worked example recomputed
  * abbreviations: expansions must match glossary.json; unknown/ambiguous ones need a sourced 'terms' entry
  * resistors: colour bands computed from the value; spoken band colours must match; 'standard' series checked
  * circuits: solved; no unintended short circuit; reversed LEDs cannot be lit; LEDs within rated current
  * on-screen text English only; voice tags limited to the allowed set; mains voltage needs a safety line
  * the independent reviewer's review.json must exist and pass (Layer 2)
Writes checks/verify.json.
"""
import json
import math
import re
import sys
from collections import Counter
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import electro as E  # noqa: E402
from prepare import all_components, resolve_visual  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
ML_RE = re.compile(r"[ഀ-ൿ]")
TAG_RE = re.compile(r"<[^>]+>")
ALLOWED_TAGS = {"<short pause>", "<medium pause>", "<long pause>"}
SHORT_CAPS_OK = {"ON", "OFF", "NOT", "ALL", "ONE", "TWO", "ZERO", "HIGH", "LOW", "FAST", "SLOW", "HEAT", "LOAD",
                 "OPEN", "SAME", "MORE", "LESS", "FLOW", "PUSH", "PULL", "STOP", "SAFE", "NEVER", "ALWAYS", "OHM",
                 "VOLT", "AMP", "WATT", "LEG", "DOWN", "UP", "IN", "OUT", "NO", "YES", "WHY", "HOW", "BAND", "GAIN", "GATE",
                 "BASE", "PLUS", "MINUS", "LONG", "FLAT", "HOLD", "LOOP", "PATH", "SINK", "DROP", "RISE", "FALL"}
COLOR_WORDS = set(E.COLORS) | {"gold", "silver", "gray", "purple"}
MAINS_RE = re.compile(r"\b(mains|230\s?V|220\s?V|240\s?V|110\s?V|120\s?V|wall socket|power outlet|plug point)\b", re.I)
SAFETY_RE = re.compile(r"(danger|never touch|safety|safe distance|switch off|unplug|qualified|ശ്രദ്ധ|അപകട)", re.I)


def words(line):
    return [w for w in TAG_RE.sub(" ", line).split() if w.strip()]


def screen_texts(reel):
    """(where, text) for everything drawn on screen."""
    out = []

    def vis_texts(v, where):
        if not v:
            return
        t = v.get("type")
        for c in all_components(v):
            for k in ("label", "part", "code", "reading"):
                if c.get(k):
                    out.append((f"{where} component {c.get('id')} {k}", str(c[k])))
        for l in v.get("labels", []):
            if l.get("text"):
                out.append((f"{where} label", l["text"]))
            if l.get("_text"):
                out.append((f"{where} label", l["_text"]))
        if t == "parts":
            for p in v["parts"]:
                if p.get("name"):
                    out.append((f"{where} part name", p["name"]))
        if t == "compare":
            for s in ("left", "right"):
                out.append((f"{where} compare title", v[s]["title"]))
                for p in v[s].get("points", []):
                    out.append((f"{where} compare point", p["text"] if isinstance(p, dict) else p))
        if t == "equation":
            out.append((f"{where} formula", v["formula"]))
            for r in v.get("vars", []):
                out.append((f"{where} variable", f"{r['sym']} {r['name']} {r.get('unit', '')}"))
            ex = v.get("example")
            if ex:
                out.append((f"{where} example", " ".join(ex["given"].values()) + " " + ex["answer"]))
        if t == "takeaway":
            out.append((f"{where} takeaway", v["text"]))
        if t == "outro":
            out.append((f"{where} next", v.get("next", "")))

    for i, s in enumerate(reel["scenes"]):
        out.append((f"scene {i + 1} heading", s.get("heading", "")))
        if s.get("tag"):
            out.append((f"scene {i + 1} tag", s["tag"]))
        vis_texts(s.get("visual"), f"scene {i + 1}")
    th = reel.get("thumbnail", {})
    for k in ("tag", "pre", "title", "subtitle", "heading"):
        if th.get(k):
            out.append((f"thumbnail {k}", th[k]))
    vis_texts(th.get("visual"), "thumbnail")
    hero = th.get("hero") or []
    vis_texts({"type": "parts", "parts": hero if isinstance(hero, list) else [hero]}, "thumbnail hero")
    return out


class Checker:
    def __init__(self, reel_dir, need_review=True):
        self.dir = Path(reel_dir)
        self.reel = json.loads((self.dir / "reel.json").read_text(encoding="utf-8"))
        self.glossary = {k: v for k, v in json.loads((ROOT / "glossary.json").read_text(encoding="utf-8")).items()
                         if not k.startswith("_")}
        self.ambiguous = set(json.loads((ROOT / "glossary.json").read_text(encoding="utf-8")).get("_ambiguous", []))
        self.cfg = json.loads((ROOT / "config.json").read_text(encoding="utf-8"))
        self.errors, self.warnings = [], []
        self.registry = set()
        self.need_review = need_review

    def err(self, m):
        self.errors.append(m)

    def warn(self, m):
        self.warnings.append(m)

    def add_num(self, v):
        if v is None or (isinstance(v, float) and (math.isnan(v) or math.isinf(v))):
            return
        v = abs(float(v))
        for k in (1, 1e3, 1e-3, 1e6, 1e-6, 100):
            self.registry.add(v * k)

    def known(self, x):
        if x == 0:
            return True
        return any(math.isclose(x, r, rel_tol=0.01, abs_tol=1e-9) for r in self.registry)

    # ------------------------------------------------------------ structure
    def structure(self):
        r = self.reel
        th = r.get("thumbnail", {})
        if not th.get("title") or not th.get("hero") and not th.get("image"):
            self.err("thumbnail needs 'title' and a 'hero' part (or an 'image' file)")
        for k in ("date", "publish_at", "chapter", "topic", "title", "fact_sheet", "scenes", "thumbnail", "caption", "hashtags"):
            if k not in r:
                self.err(f"missing '{k}'")
        try:
            if datetime.fromisoformat(r["publish_at"]).utcoffset() is None:
                self.err("publish_at needs a timezone offset")
        except Exception:
            self.err("publish_at is not ISO 8601")
        sc = r.get("scenes", [])
        if not 5 <= len(sc) <= 11:
            self.err(f"{len(sc)} scenes (want 5-11)")
        if sc and (sc[-1].get("visual") or {}).get("type") != "outro":
            self.err("last scene must be the outro (next episode + call to action)")
        ids = {f["id"] for f in r.get("fact_sheet", [])}
        for f in r.get("fact_sheet", []):
            src = f.get("sources") or []
            if not src:
                self.err(f"fact {f['id']} has no source")
            if not any(str(s).startswith(("http", "code:", "glossary.json")) for s in src):
                self.err(f"fact {f['id']} needs a link, glossary.json or a code check as its source")
            for n in E.numbers_in(f.get("claim", "")):
                self.add_num(n)
        for i, s in enumerate(sc):
            vt = (s.get("visual") or {}).get("type")
            if vt != "outro" and not s.get("facts"):
                self.err(f"scene {i + 1}: list the fact ids that back it ('facts')")
            for fid in s.get("facts", []):
                if fid not in ids:
                    self.err(f"scene {i + 1}: fact '{fid}' is not in the fact sheet")
            en, ml = s.get("en", []), s.get("ml", [])
            if len(en) != len(ml):
                self.err(f"scene {i + 1}: English has {len(en)} lines, Malayalam {len(ml)} (must match for sync)")
            if not 1 <= len(en) <= 7:
                self.err(f"scene {i + 1}: {len(en)} lines (want 1-7)")
            for lang, lines in (("en", en), ("ml", ml)):
                for j, line in enumerate(lines):
                    n = len(words(line))
                    if lang == "en" and not 2 <= n <= 9:
                        self.warn(f"scene {i + 1} en line {j + 1}: {n} words (style: 3-8)")
                    if lang == "en" and ML_RE.search(line):
                        self.err(f"scene {i + 1} en line {j + 1}: Malayalam text in the English script")
                    if lang == "ml" and not ML_RE.search(line):
                        self.warn(f"scene {i + 1} ml line {j + 1}: no Malayalam text")
                    for tag in TAG_RE.findall(line):
                        if tag not in ALLOWED_TAGS:
                            self.err(f"scene {i + 1} {lang} line {j + 1}: tag {tag} not allowed")
                    if re.search(r"[\[\]{}()]", TAG_RE.sub("", line)):
                        self.err(f"scene {i + 1} {lang} line {j + 1}: brackets are not allowed in spoken text")
            # visual cue indexes must exist
            for at in re.findall(r'"(?:at|answer_at|symbol_at|current_at|cta_at)":\s*(\d+)', json.dumps(s.get("visual") or {})):
                if int(at) >= len(en):
                    self.err(f"scene {i + 1}: a visual cue points at line {int(at) + 1}, but the scene has {len(en)} lines")
        for lang in ("en", "ml"):
            tags = sum(len(TAG_RE.findall(l)) for s in sc for l in s.get(lang, []))
            if tags > 3:
                self.err(f"{lang}: {tags} voice tags (max 3)")
            caps = sum(1 for s in sc for l in s.get(lang, []) for w in words(l)
                       if re.fullmatch(r"[A-Z]{3,}[A-Z'’-]*", w.strip(",.:;!?")) and w.strip(",.:;!?") not in self.glossary)
            nlines = sum(len(s.get(lang, [])) for s in sc)
            if caps > max(1, nlines // 2):
                self.warn(f"{lang}: {caps} CAPITALS stress words for {nlines} lines (style: at most one every two sentences)")

    # ------------------------------------------------------------ visuals, components, circuits, equations
    def visuals(self):
        r = self.reel
        self.add_num(r.get("chapter", 0))
        allv = [(f"scene {i + 1}", s.get("visual"), s) for i, s in enumerate(r["scenes"])]
        allv.append(("thumbnail", r.get("thumbnail", {}).get("visual"), None))
        hero = r.get("thumbnail", {}).get("hero") or []
        if hero:
            allv.append(("thumbnail hero", {"type": "parts", "parts": hero if isinstance(hero, list) else [hero]}, None))
        for where, v, scene in allv:
            if not v:
                continue
            try:
                resolve_visual(v)
            except Exception as e:
                self.err(f"{where}: visual cannot be built: {e}")
                continue
            for c in all_components(v):
                self.component(where, c, scene)
            t = v["type"]
            if t == "circuit":
                self.circuit(where, v)
            if t == "equation":
                errs, warns, info = E.check_equation(v)
                for e in errs:
                    self.err(f"{where}: {e}")
                for w in warns:
                    self.warn(f"{where}: {w}")
                ex = v.get("example")
                if ex:
                    for val in list(ex["given"].values()) + [ex["answer"]]:
                        try:
                            q, _ = E.parse_quantity(val)
                            self.add_num(q)
                        except Exception:
                            pass
                    self.subexpressions(v)
                    for c in info.get("computed", []):
                        self.add_num(c)

    def subexpressions(self, v):
        """Register every intermediate value of the worked example (e.g. 9 - 2 = 7)."""
        try:
            import sympy as sp
            L, Rr, loc = E.parse_equation(v["formula"])
            ex = v["example"]
            subs = {loc[E.to_sympy_text(k)]: E.parse_quantity(val)[0] for k, val in ex["given"].items()}
            side = Rr if str(L) == E.to_sympy_text(ex["find"]) else L
            for node in sp.preorder_traversal(side):
                try:
                    val = float(node.subs(subs))
                    self.add_num(val)
                except Exception:
                    pass
        except Exception as e:
            self.warn(f"could not list example sub-steps: {e}")

    def component(self, where, c, scene):
        k = c["kind"]
        if k == "resistor":
            ohms = float(c["ohms"])
            self.add_num(ohms)
            bands = c.get("_bands", [])
            if c.get("bands") and [b.lower() for b in c["bands"]] != bands:
                self.err(f"{where}: resistor {c.get('id')} bands {c['bands']} are wrong for {ohms} Ω (should be {bands})")
            if c.get("standard") and not E.in_series(ohms, c["standard"]):
                self.err(f"{where}: {ohms} Ω is not a standard {c['standard']} value")
            self.add_num(c.get("tolerance", 5))
            for b in bands:
                if b in E.BAND_VALUE:
                    self.add_num(E.BAND_VALUE[b])
            for exp, col in E.MULT.items():
                if col in bands:
                    self.add_num(10 ** exp)
            if scene:
                for lang in ("en", "ml"):
                    # a run of 3+ colour words read out in one line is a band sequence and must be exact
                    for l in scene.get(lang, []):
                        ws = [w.lower() for w in re.findall(r"[A-Za-z]+", TAG_RE.sub("", l))]
                        runs, cur = [], []
                        for w in ws + ["."]:
                            if w in COLOR_WORDS:
                                cur.append(w)
                            else:
                                if len(cur) >= 3:
                                    runs.append(cur)
                                cur = []
                        for seq in runs:
                            if seq != bands[:len(seq)] or len(seq) < len(bands) - 1:
                                self.err(f"{where} ({lang}): says colours {seq}, but {ohms:g} Ω is {bands}")
        if k == "breadboard" and (c.get("parts") or c.get("battery")):
            self.breadboard(where, c, scene)
        if k == "battery":
            self.add_num(float(c["volts"]))
        if k == "potentiometer":
            self.add_num(float(c["ohms"]))
            if "pos" in c:
                p = float(c["pos"])
                if not 0 <= p <= 1:
                    self.err(f"{where}: potentiometer {c.get('id')} pos must be 0..1")
                self.add_num(float(c["ohms"]) * p)
        if k == "pwm_wave":
            duty = float(c.get("duty", 50))
            if not 0 <= duty <= 100:
                self.err(f"{where}: pwm_wave duty must be 0..100")
            self.add_num(duty)
            self.add_num(float(c.get("vmax", 5)))
        if k == "led" and c.get("level") is not None and not 0 <= float(c["level"]) <= 1:
            self.err(f"{where}: led {c.get('id')} level must be 0..1")
        if k == "buzzer":
            for f in ("volts", "ma", "vmin", "vmax", "hz"):
                if f in c:
                    self.add_num(float(c[f]))
            if "volts" not in c or "ma" not in c:
                self.err(f"{where}: buzzer {c.get('id')} needs its rated 'volts' and 'ma' (from the datasheet)")
        if k == "battery" and c.get("cells"):
            self.add_num(float(c["cells"]))
            self.add_num(1.5)
            if abs(float(c["cells"]) * 1.5 - float(c["volts"])) > 1e-6:
                self.err(f"{where}: battery holder with {c['cells']} cells must be {float(c['cells']) * 1.5:g} V")
        if k in ("led", "diode"):
            self.add_num(float(c.get("vf", 2.0 if k == "led" else 0.7)))
            if c.get("imax"):
                self.add_num(float(c["imax"]))
        if k == "capacitor" and c.get("label"):
            for n in E.numbers_in(c["label"]):
                self.add_num(n)
        if k == "multimeter" and (c.get("test") or {}).get("ohms"):
            self.add_num(float(c["test"]["ohms"]))
        if k == "multimeter" and c.get("reading") and not c.get("_reading"):
            self.warn(f"{where}: multimeter reading '{c['reading']}' is typed by hand; it is checked against the number registry only")

    def breadboard(self, where, c, scene):
        """A build on the breadboard: check the wiring forms a correct series loop, then solve it like a circuit."""
        circ, errs = E.breadboard_series(c)
        for e in errs:
            self.err(f"{where}: breadboard build: {e}")
        if circ is None or errs:
            return
        if any(it.get("kind") == "button" for it in c.get("parts", [])):
            # which legs of a 4-leg button are paired inside depends on the part, so the build must give the
            # same loop either way (true when it uses diagonally opposite legs)
            alt, alt_errs = E.breadboard_series(c, button_pairs="cols")
            sig = lambda cc: [(x["id"], bool(x.get("reversed"))) for x in cc["top"]] if cc else None  # noqa: E731
            if alt_errs or sig(alt) != sig(circ):
                self.err(f"{where}: breadboard build depends on which button legs are paired inside "
                         "(use diagonally opposite legs): " + "; ".join(alt_errs or ["different loop"]))
        for it in circ["top"]:
            self.component(where, it, scene)
            if it["kind"] == "led" and it.get("reversed") and it.get("on"):
                self.err(f"{where}: LED {it['id']} is plugged in backwards, so it cannot be lit")
        self.add_num(float(circ["battery"]["volts"]))
        self.circuit(where, circ)

    def circuit(self, where, v):
        sol = E.solve_circuit(v)
        if sol.get("unknown"):
            self.err(f"{where}: circuit has a part the solver cannot model; give it a value (e.g. bulb 'ohms')")
            return
        if sol.get("short_circuit"):
            if not v.get("expect_short"):
                self.err(f"{where}: this circuit is a SHORT CIRCUIT (no resistance limits the current). "
                         "Add a resistor, or set expect_short: true if showing a short on purpose")
            return
        self.add_num(sol["V"])
        self.add_num(sol["I"])
        for cid, st in sol["comp"].items():
            self.add_num(st.get("I"))
            self.add_num(st.get("V"))
        for b in sol.get("branch_I", []):
            self.add_num(b)
        for c in all_components(v):
            if c["kind"] == "buzzer":
                st = sol["comp"].get(c["id"], {})
                vb = st.get("V") or 0
                if (st.get("I") or 0) > 0 and "vmin" in c and "vmax" in c and not float(c["vmin"]) <= vb <= float(c["vmax"]):
                    self.err(f"{where}: buzzer {c['id']} gets {vb:g} V, outside its operating range {c['vmin']}-{c['vmax']} V")
                if c.get("reversed") and c.get("on"):
                    self.err(f"{where}: buzzer {c['id']} is connected backwards, so it cannot sound")
            if c["kind"] == "led":
                I = sol["comp"].get(c["id"], {}).get("I", 0)
                imax = float(c.get("imax", 0.02))
                if c.get("reversed") and c.get("on"):
                    self.err(f"{where}: LED {c['id']} is reversed (cathode to +), so it cannot be lit")
                if I > imax * 1.001 and not v.get("expect_damage"):
                    self.err(f"{where}: LED {c['id']} would carry {E.fmt_si(I, 'A')} (> rated {E.fmt_si(imax, 'A')})")
        if v.get("labels"):
            for l in v["labels"]:
                if l.get("show") == "text":
                    for n in E.numbers_in(l.get("text", "")):
                        if not self.known(n):
                            self.err(f"{where}: label '{l['text']}' has a number the circuit does not produce")

    # ------------------------------------------------------------ numbers everywhere
    def numbers(self):
        r = self.reel
        texts = [(w, t) for w, t in screen_texts(r)]
        for i, s in enumerate(r["scenes"]):
            for lang in ("en", "ml"):
                for j, l in enumerate(s.get(lang, [])):
                    texts.append((f"scene {i + 1} {lang} line {j + 1}", TAG_RE.sub("", l)))
        for lang in ("en", "ml"):
            texts.append((f"{lang} caption", r.get("caption", {}).get(lang, "")))
            texts.append((f"{lang} title", r.get("title", {}).get(lang, "")))
        for where, t in texts:
            t = re.sub(r"(?i)chapter\s*\d+", "", t)
            t = re.sub(r"\bV_?[sf]\b|\b[A-Z]_\w+", "", t)
            for n in E.numbers_in(t):
                if not self.known(n):
                    self.err(f"{where}: number {n:g} is not backed by the fact sheet or a computed value ('{t.strip()[:70]}')")
        for i, s in enumerate(r["scenes"]):
            a = Counter(round(x, 6) for l in s.get("en", []) for x in E.numbers_in(TAG_RE.sub("", l)))
            b = Counter(round(x, 6) for l in s.get("ml", []) for x in E.numbers_in(TAG_RE.sub("", l)))
            if a != b:
                self.err(f"scene {i + 1}: English says numbers {sorted(a.elements())}, Malayalam says {sorted(b.elements())}")

    # ------------------------------------------------------------ abbreviations
    def abbreviations(self):
        r = self.reel
        terms = r.get("terms", {})
        norm = lambda s: re.sub(r"[^a-z]", "", s.lower())  # noqa: E731
        for k, v in terms.items():
            if k in self.glossary and norm(v) != norm(self.glossary[k]):
                self.err(f"'{k}' is expanded as '{v}', but it stands for '{self.glossary[k]}'")
            if k not in self.glossary and not any(k in f["claim"] for f in r["fact_sheet"]):
                self.err(f"'{k}' is not in glossary.json: add a fact with a source that states what it stands for")
        texts = [t for _, t in screen_texts(r)]
        texts += [TAG_RE.sub("", l) for s in r["scenes"] for lang in ("en", "ml") for l in s.get(lang, [])]
        texts += [r.get("caption", {}).get(l, "") for l in ("en", "ml")]
        used = set()
        for t in texts:
            for w in re.findall(r"[A-Za-z0-9][A-Za-z0-9'’-]*", t):
                stem = re.sub(r"(?:['’]s|s|-\w+)$", "", w) if not w.isupper() else w
                stem = stem.strip("'’-")
                if len(stem) >= 2 and stem[0].isalpha() and (stem.upper() == stem or stem in self.glossary):
                    if stem in self.glossary or len(stem) <= 4:
                        used.add(stem)
            # expansions written out: "LED means Light Emitting Diode", "LED stands for ...", "LED (Light ...)"
            for m in re.finditer(r"\b([A-Z][A-Za-z0-9-]{1,7})\s*(?:means|stands for|is short for|=|\()\s*([A-Z][A-Za-z' -]{4,60})", t):
                ab, exp = m.group(1), m.group(2)
                ref = self.glossary.get(ab) or terms.get(ab)
                if ref and not norm(exp).startswith(norm(ref)):
                    self.err(f"'{ab}' expanded as '{exp.strip()}', but it stands for '{ref}'")
        for tok in sorted(used):
            if tok in self.ambiguous and tok not in terms:
                self.err(f"'{tok}' has more than one meaning: define it in 'terms' with a sourced fact")
            elif tok in self.glossary or tok in terms:
                continue
            elif len(tok) <= 4 and tok not in SHORT_CAPS_OK and not re.fullmatch(r"\d+[A-Za-z]*", tok):
                self.err(f"unknown abbreviation '{tok}': add it to 'terms' with a sourced fact (or write the word normally)")

    # ------------------------------------------------------------ language and safety
    def language_and_safety(self):
        for where, t in screen_texts(self.reel):
            if ML_RE.search(t or ""):
                self.err(f"{where}: on-screen text must be English only ('{t[:40]}')")
        alltext = " ".join(TAG_RE.sub("", l) for s in self.reel["scenes"] for l in s.get("en", []))
        if MAINS_RE.search(alltext) and not SAFETY_RE.search(alltext):
            self.err("mains voltage is mentioned: add a safety line (English and Malayalam)")
        for lang in ("en", "ml"):
            t = " ".join(TAG_RE.sub("", l) for s in self.reel["scenes"] for l in s.get(lang, []))
            if MAINS_RE.search(t) and not SAFETY_RE.search(t):
                self.err(f"{lang}: mains voltage is mentioned without a safety line")

    def review(self):
        p = self.dir / "review.json"
        if not p.exists():
            (self.err if self.need_review else self.warn)("independent review (review.json) is missing")
            return
        rv = json.loads(p.read_text(encoding="utf-8"))
        if rv.get("verdict") != "pass":
            self.err(f"independent reviewer did not pass this reel: {rv.get('issues')}")

    # ------------------------------------------------------------ reach rules (owner, from 2026-12-21)
    def reach(self):
        """Hook-first rules from the page analysis: a stranger must get the opening with zero earlier chapters."""
        r = self.reel
        if str(r.get("date", "")) < "2026-12-21":
            return
        sc = r.get("scenes", [])
        for lang in ("en", "ml"):
            tags = r.get("hashtags", {}).get(lang, [])
            if len(tags) != 5:
                self.err(f"{lang}: {len(tags)} hashtags (use exactly 5)")
        if sc:
            v0 = sc[0].get("visual") or {}
            kinds = [c.get("kind") for c in ([v0.get("component")] if v0.get("component") else [])
                     + [p.get("component", {}) for p in v0.get("parts", [])]]
            if v0.get("type") in ("equation", "takeaway", "outro") or "code_editor" in kinds:
                self.err("scene 1 must show a recognisable object or result, not code, an equation or a text card")
            words = len(TAG_RE.sub("", " ".join(sc[0].get("en", []))).split())
            if words > 14:
                self.err(f"hook (scene 1) is {words} English words; keep it to 12 or fewer so the big first-frame caption fits")
            elif words > 12:
                self.warn(f"hook (scene 1) is {words} English words; 12 or fewer reads best on the first frame")
        code = sum(1 for s in sc if ((s.get("visual") or {}).get("component") or {}).get("kind") == "code_editor")
        if code > 2:
            self.err(f"{code} code scenes; code may be at most 2 scenes (about 20% of the reel)")

    def run(self):
        self.structure()
        self.reach()
        if self.errors and any("missing" in e for e in self.errors):
            return self
        self.visuals()
        self.numbers()
        self.abbreviations()
        self.language_and_safety()
        self.review()
        return self


def main():
    d = Path(sys.argv[1])
    c = Checker(d, need_review="--no-review" not in sys.argv).run()
    (d / "checks").mkdir(exist_ok=True)
    (d / "checks" / "verify.json").write_text(json.dumps({"ok": not c.errors, "errors": c.errors, "warnings": c.warnings},
                                                         ensure_ascii=False, indent=1), encoding="utf-8")
    for w in c.warnings:
        print("warning:", w)
    for e in c.errors:
        print("ERROR:", e)
    print("OK" if not c.errors else f"{len(c.errors)} error(s)")
    sys.exit(1 if c.errors else 0)


if __name__ == "__main__":
    main()
