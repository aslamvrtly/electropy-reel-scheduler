"""Shared electronics logic: values, units, colour codes, circuit solving, equation checks.

Everything the video shows as a number is computed here, so the picture and the maths
can never disagree. Used by prepare.py (render data) and verify.py (fact checks).
"""
import math
import re

# ---------------------------------------------------------------- values and units
PREFIX = {"p": 1e-12, "n": 1e-9, "u": 1e-6, "µ": 1e-6, "μ": 1e-6, "m": 1e-3, "": 1.0,
          "k": 1e3, "K": 1e3, "M": 1e6, "G": 1e9}
UNIT_ALIASES = {
    "v": "V", "volt": "V", "volts": "V",
    "a": "A", "amp": "A", "amps": "A", "ampere": "A", "amperes": "A",
    "ω": "Ω", "ohm": "Ω", "ohms": "Ω", "Ω": "Ω", "r": "Ω",
    "w": "W", "watt": "W", "watts": "W",
    "f": "F", "farad": "F", "farads": "F",
    "h": "H", "henry": "H",
    "hz": "Hz", "hertz": "Hz",
    "s": "s", "sec": "s", "second": "s", "seconds": "s",
    "c": "C", "coulomb": "C", "coulombs": "C",
    "j": "J", "joule": "J", "joules": "J",
    "wh": "Wh", "mah": "mAh",
}
# SI dimensions as exponents of (M, L, T, I)
DIMS = {
    "V": (1, 2, -3, -1), "A": (0, 0, 0, 1), "Ω": (1, 2, -3, -2), "W": (1, 2, -3, 0),
    "F": (-1, -2, 4, 2), "H": (1, 2, -2, -2), "Hz": (0, 0, -1, 0), "s": (0, 0, 1, 0),
    "C": (0, 0, 1, 1), "J": (1, 2, -2, 0), "1": (0, 0, 0, 0),
}
QUANTITY_UNIT = {
    "voltage": "V", "potential difference": "V", "emf": "V", "current": "A", "resistance": "Ω",
    "power": "W", "capacitance": "F", "inductance": "H", "frequency": "Hz", "time": "s",
    "charge": "C", "energy": "J", "time constant": "s", "reactance": "Ω", "impedance": "Ω",
}

_QTY = re.compile(r"^\s*([-+]?\d+(?:\.\d+)?)\s*([pnuµμmkKMG]?)\s*(Ω|[A-Za-zΩω]+)?\s*$")


def parse_quantity(text):
    """'220 Ω' -> (220.0, 'Ω'); '20 mA' -> (0.02, 'A'); '4.7k' -> (4700.0, None)."""
    s = str(text).strip().replace(",", "")
    m = _QTY.match(s)
    if not m:
        raise ValueError(f"cannot read quantity '{text}'")
    num, pre, unit = float(m.group(1)), m.group(2), m.group(3)
    if unit:
        u = UNIT_ALIASES.get(unit.lower(), UNIT_ALIASES.get(unit, unit))
        if u not in DIMS and unit and unit[0] in PREFIX and not pre:
            # e.g. 'mA' parsed as unit 'mA': split prefix
            p2, rest = unit[0], unit[1:]
            u2 = UNIT_ALIASES.get(rest.lower(), rest)
            if u2 in DIMS:
                return num * PREFIX[p2], u2
        if u in ("mAh",):
            return num, u
        return num * PREFIX[pre], u
    return num * PREFIX[pre], None


def fmt_si(value, unit, digits=3):
    """4.4 -> '4.4 V'; 0.0204 A -> '20.4 mA'; 4700 Ω -> '4.7 kΩ'."""
    if value == 0:
        return f"0 {unit}"
    steps = [(1e9, "G"), (1e6, "M"), (1e3, "k"), (1, ""), (1e-3, "m"), (1e-6, "µ"), (1e-9, "n"), (1e-12, "p")]
    for mult, p in steps:
        if abs(value) >= mult * 0.9995:
            v = value / mult
            break
    else:
        mult, p, v = 1e-12, "p", value / 1e-12
    if unit in ("V", "Hz", "s") and p == "k" and unit == "V":
        pass
    s = f"{v:.{digits}g}"
    if "e" in s:
        s = f"{v:.2f}"
    return f"{s} {p}{unit}"


# ---------------------------------------------------------------- resistor colour code
COLORS = ["black", "brown", "red", "orange", "yellow", "green", "blue", "violet", "grey", "white"]
MULT = {-2: "silver", -1: "gold", **{i: COLORS[i] for i in range(10)}}
TOL = {1: "brown", 2: "red", 0.5: "green", 0.25: "blue", 0.1: "violet", 5: "gold", 10: "silver", 20: None}


def resistor_bands(ohms, tolerance=5):
    """Return list of band colour names (4-band for 5/10/20 %, 5-band for <=2 %)."""
    if ohms <= 0:
        raise ValueError("resistance must be > 0")
    digits = 3 if tolerance <= 2 else 2
    exp = math.floor(math.log10(ohms)) - (digits - 1)
    sig = round(ohms / 10 ** exp)
    if sig >= 10 ** digits:
        sig //= 10; exp += 1
    if abs(sig * 10 ** exp - ohms) > ohms * 1e-6:
        raise ValueError(f"{ohms} Ω needs more than {digits} significant digits")
    if exp not in MULT:
        raise ValueError(f"{ohms} Ω is outside the colour-code range")
    bands = [COLORS[int(c)] for c in str(sig).zfill(digits)] + [MULT[exp]]
    if tolerance not in TOL:
        raise ValueError(f"unsupported tolerance {tolerance}%")
    if TOL[tolerance]:
        bands.append(TOL[tolerance])
    return bands


def bands_to_ohms(bands):
    t = [b for b in bands]
    n_digits = 3 if len(t) == 5 else 2
    digs = "".join(str(COLORS.index(b)) for b in t[:n_digits])
    mult_exp = {v: k for k, v in MULT.items()}[t[n_digits]]
    return int(digs) * 10 ** mult_exp


# ---------------------------------------------------------------- components
def comp_resistance(c):
    """Return (ohms, forward_voltage, conducts_both_ways) for the simple DC model."""
    k = c["kind"]
    if k == "resistor":
        return float(c["ohms"]), 0.0, True
    if k == "bulb":
        return float(c.get("ohms", 0)) or None, 0.0, True
    if k in ("led", "diode"):
        vf = float(c.get("vf", 2.0 if k == "led" else 0.7))
        return float(c.get("ohms", 0.0)), vf, False
    if k == "switch":
        return (0.0 if c.get("closed", True) else math.inf), 0.0, True
    if k == "button":  # normally open push button: closed only while pressed
        return (0.0 if c.get("pressed", False) else math.inf), 0.0, True
    if k == "potentiometer":  # wired as a variable resistor: one end + wiper, pos = wiper position 0..1
        return float(c["ohms"]) * float(c.get("pos", 1.0)), 0.0, True
    if k == "buzzer":  # active buzzer: polarized load drawing its rated current (ma) at its rated voltage (volts)
        return float(c["volts"]) / (float(c["ma"]) / 1000.0), 0.0, False
    if k in ("wire", "fuse"):
        return 0.0, 0.0, True
    if k == "multimeter":  # ideal meter: on current (A/mA) almost no resistance, on volts (V/V~) almost no current
        mode = c.get("mode", "V")
        if mode in ("A", "mA"):
            return 0.0, 0.0, True
        if mode in ("V", "V~"):
            return math.inf, 0.0, True
    return None, 0.0, True


def string_iv(comps, reversed_flags):
    """A series string: returns (R_total, Vf_total, blocked, unknown)."""
    R = 0.0; vf = 0.0; blocked = False; unknown = False
    for c in comps:
        r, v, both = comp_resistance(c)
        if r is None:
            unknown = True; continue
        if r == math.inf:
            blocked = True
        if not both and c.get("reversed"):
            blocked = True
        R += r if r != math.inf else 0; vf += v
    return R, vf, blocked, unknown


def solve_circuit(circ):
    """Ladder circuit: battery (+ at top) -> top components -> parallel branches -> back to -.

    Returns dict with total current and per-component current/voltage, or {'unknown': True}.
    Conventional current flows out of + : along the top rail left->right, down each branch.
    """
    bat = circ["battery"]
    V = float(bat["volts"])
    top = circ.get("top", [])
    branches = circ.get("branches", [])
    Rt, vft, blk_t, unk_t = string_iv(top, None)
    info = [string_iv(b, None) for b in branches]
    if unk_t or any(i[3] for i in info):
        return {"unknown": True}
    res = {"V": V, "comp": {}}

    def branch_current(vab, i):
        R, vf, blk, _ = info[i]
        if blk or vab <= vf:
            return 0.0
        if R == 0:
            return math.inf
        return (vab - vf) / R

    def total_from_vab(vab):
        return sum(branch_current(vab, i) for i in range(len(branches))) if branches else None

    if blk_t:
        I = 0.0; vab = 0.0
    elif not branches:
        # a single loop made only of top components
        I = 0.0 if V <= vft else (math.inf if Rt == 0 else (V - vft) / Rt); vab = 0.0
    elif Rt == 0:
        vab = max(0.0, V - vft)
        I = total_from_vab(vab)
    else:
        # find vab in [0, V - vft] such that V - vft - I*Rt = vab
        lo, hi = 0.0, max(0.0, V - vft)
        for _ in range(200):
            mid = (lo + hi) / 2
            I = total_from_vab(mid)
            lhs = V - vft - (I * Rt if I != math.inf else math.inf)
            if lhs > mid:
                lo = mid
            else:
                hi = mid
        vab = (lo + hi) / 2
        I = total_from_vab(vab)
        if Rt > 0:
            I = max(0.0, (V - vft - vab) / Rt)
            # ideal branches (R = 0, e.g. an LED alone) carry whatever the rest does not
            finite = [i for i in range(len(branches)) if info[i][0] > 0 or info[i][2]]
            ideal = [i for i in range(len(branches)) if i not in finite and abs(vab - info[i][1]) < 1e-6]
            rest = I - sum(branch_current(vab, i) for i in finite)
            fixed = {i: branch_current(vab, i) for i in finite}
            for i in ideal:
                fixed[i] = max(0.0, rest) / len(ideal)
            for i in range(len(branches)):
                fixed.setdefault(i, 0.0)
            branch_current = lambda _v, i, _f=fixed: _f[i]  # noqa: E731
    if I == math.inf:
        res["short_circuit"] = True
        return res
    res["I"] = I
    for c in top:
        r, v, _ = comp_resistance(c)
        res["comp"][c["id"]] = {"I": I, "V": (I * r + (v if I > 0 else 0)) if r is not None else None}
    for i, b in enumerate(branches):
        Ib = branch_current(vab, i) if branches else 0
        for c in b:
            r, v, _ = comp_resistance(c)
            vc = None
            if r is not None and r != math.inf:
                vc = Ib * r + (v if Ib > 0 else 0)
            res["comp"][c["id"]] = {"I": Ib, "V": vc}
        res.setdefault("branch_I", []).append(Ib)
    # open switch in a branch: voltage across it equals vab minus drops (show as vab)
    return res


# ---------------------------------------------------------------- equations
def _sym():
    import sympy
    return sympy


KNOWN_LAWS = {
    "Ohm's law": [("V", "I*R")],
    "Electrical power": [("P", "V*I"), ("P", "I**2*R"), ("P", "V**2/R")],
    "Series resistance": [("R", "R1+R2"), ("R", "R1+R2+R3"), ("R_t", "R1+R2"), ("R_t", "R1+R2+R3")],
    "Parallel resistance (2)": [("R", "R1*R2/(R1+R2)"), ("R_t", "R1*R2/(R1+R2)")],
    "Parallel resistance": [("1/R", "1/R1+1/R2"), ("1/R_t", "1/R1+1/R2"), ("1/R", "1/R1+1/R2+1/R3")],
    "Capacitor charge": [("Q", "C*V")],
    "RC time constant": [("tau", "R*C"), ("τ", "R*C"), ("T", "R*C")],
    "Charge and current": [("Q", "I*t")],
    "Energy": [("E", "P*t"), ("W", "P*t"), ("E", "V*I*t")],
    "Frequency and period": [("f", "1/T"), ("T", "1/f")],
    "LED resistor": [("R", "(V_s-V_f)/I"), ("R", "(Vs-Vf)/I"), ("R", "(V_supply-V_f)/I")],
    "Capacitive reactance": [("X_C", "1/(2*pi*f*C)"), ("Xc", "1/(2*pi*f*C)")],
    "Inductive reactance": [("X_L", "2*pi*f*L"), ("XL", "2*pi*f*L")],
    "Voltage divider": [("V_out", "V_in*R2/(R1+R2)"), ("Vout", "Vin*R2/(R1+R2)")],
    "Capacitor energy": [("E", "C*V**2/2")],
    "Transformer ratio": [("V_s/V_p", "N_s/N_p"), ("Vs/Vp", "Ns/Np")],
    "Series capacitance (2)": [("C", "C1*C2/(C1+C2)")],
    "Parallel capacitance": [("C", "C1+C2"), ("C", "C1+C2+C3")],
}


def to_sympy_text(s):
    s = s.replace("×", "*").replace("·", "*").replace("÷", "/").replace("−", "-")
    s = s.replace("²", "**2").replace("³", "**3").replace("√", "sqrt").replace("π", "pi")
    s = s.replace("τ", "tau").replace("Ω", "Ohm")
    s = re.sub(r"(?<=[A-Za-z0-9)])\s+(?=[A-Za-z(])", "*", s)
    return s


def parse_equation(formula):
    sp = _sym()
    if formula.count("=") != 1:
        raise ValueError(f"equation must contain exactly one '=': {formula}")
    l, r = formula.split("=")
    loc = {"pi": sp.pi, "sqrt": sp.sqrt}
    names = set(re.findall(r"[A-Za-z_][A-Za-z_0-9]*", to_sympy_text(formula))) - {"pi", "sqrt"}
    for n in names:
        loc[n] = sp.Symbol(n, positive=True)
    return sp.sympify(to_sympy_text(l), locals=loc), sp.sympify(to_sympy_text(r), locals=loc), loc


def match_known_law(formula):
    """Return the law name if the formula is algebraically one of the known laws."""
    sp = _sym()
    try:
        L, Rr, loc = parse_equation(formula)
    except Exception:
        return None
    mine = sp.simplify(L - Rr)
    for name, forms in KNOWN_LAWS.items():
        for l2, r2 in forms:
            try:
                A, B, _ = parse_equation(f"{l2} = {r2}")
            except Exception:
                continue
            if {str(s) for s in (A - B).free_symbols} != {str(s) for s in mine.free_symbols}:
                continue
            other = sp.simplify(A - B)
            # same relation if one is a rearrangement of the other: solve both for a shared symbol
            sym = sorted(mine.free_symbols, key=str)[0]
            s1 = sp.solve(sp.Eq(L, Rr), sym)
            sym2 = [s for s in other.free_symbols if str(s) == str(sym)][0]
            s2 = sp.solve(sp.Eq(A, B), sym2)
            if s1 and s2 and any(sp.simplify(a - b.subs({x: loc[str(x)] for x in b.free_symbols})) == 0
                                 for a in s1 for b in s2):
                return name
    return None


def dim_of_unit(u):
    return DIMS.get(u)


def check_equation(eq):
    """Validate an equation card. Returns (errors, warnings, info)."""
    sp = _sym()
    errs, warns, info = [], [], {}
    formula = eq["formula"]
    try:
        L, Rr, loc = parse_equation(formula)
    except Exception as e:
        return [f"equation '{formula}' cannot be parsed: {e}"], [], info
    syms = {str(s) for s in (L - Rr).free_symbols}
    vars_ = {v["sym"]: v for v in eq.get("vars", [])}
    for s in syms:
        if s not in {to_sympy_text(k) for k in vars_}:
            errs.append(f"equation '{formula}': variable {s} has no chip/meaning")
    # unit <-> quantity name consistency
    dims = {}
    for k, v in vars_.items():
        u = UNIT_ALIASES.get(str(v.get("unit", "")).lower(), v.get("unit"))
        q = str(v.get("name", "")).strip().lower()
        if q in QUANTITY_UNIT and u != QUANTITY_UNIT[q]:
            errs.append(f"equation '{formula}': {k} is {v.get('name')} but unit given is {v.get('unit')} "
                        f"(should be {QUANTITY_UNIT[q]})")
        if u in DIMS:
            dims[to_sympy_text(k)] = DIMS[u]
    # dimensional analysis
    if set(dims) >= syms:
        M, Ls, T, I = sp.symbols("M L T I", positive=True)
        sub = {loc[s]: M ** dims[s][0] * Ls ** dims[s][1] * T ** dims[s][2] * I ** dims[s][3] for s in syms}
        ratio = sp.simplify(L.subs(sub) / Rr.subs(sub))
        if not ratio.is_number:
            errs.append(f"equation '{formula}': units do not balance ({ratio})")
    law = match_known_law(formula)
    info["law"] = law
    if not law:
        warns.append(f"equation '{formula}' is not in the known-law library: it must be backed by the "
                     "fact sheet and is checked by the reviewers")
    ex = eq.get("example")
    if ex:
        try:
            given = {}
            for k, val in ex["given"].items():
                num, unit = parse_quantity(val)
                given[loc[to_sympy_text(k)]] = num
                exp_u = UNIT_ALIASES.get(str(vars_.get(k, {}).get("unit", "")).lower(), vars_.get(k, {}).get("unit"))
                if unit and exp_u and unit != exp_u:
                    errs.append(f"example: {k} given in {unit} but {k} is measured in {exp_u}")
            target = loc[to_sympy_text(ex["find"])]
            sols = sp.solve(sp.Eq(L, Rr).subs(given), target)
            sols = [float(s) for s in sols if s.is_real and float(s) > 0] or [float(s) for s in sols if s.is_real]
            ans, ans_unit = parse_quantity(ex["answer"])
            if not sols:
                errs.append(f"example: cannot solve for {ex['find']}")
            elif not any(math.isclose(s, ans, rel_tol=0.01, abs_tol=1e-12) for s in sols):
                errs.append(f"example: {ex['find']} should be {fmt_si(sols[0], ans_unit or '')} "
                            f"(computed), but the card says {ex['answer']}")
            exp_u = UNIT_ALIASES.get(str(vars_.get(ex['find'], {}).get("unit", "")).lower(), vars_.get(ex['find'], {}).get("unit"))
            if ans_unit and exp_u and ans_unit != exp_u:
                errs.append(f"example answer unit {ans_unit} does not match {ex['find']}'s unit {exp_u}")
            info["computed"] = sols
        except Exception as e:
            errs.append(f"example for '{formula}' could not be checked: {e}")
    return errs, warns, info


# ---------------------------------------------------------------- numbers in text
NUM_RE = re.compile(r"(?<![A-Za-z])(\d+(?:[.,]\d+)?)")


def numbers_in(text):
    out = []
    for m in NUM_RE.finditer(text or ""):
        try:
            out.append(float(m.group(1).replace(",", ".")) if "," in m.group(1) and len(m.group(1).split(",")[1]) != 3
                       else float(m.group(1).replace(",", "")))
        except ValueError:
            pass
    return out


# ---------------------------------------------------------------- standard resistor series
E12 = [10, 12, 15, 18, 22, 27, 33, 39, 47, 56, 68, 82]
E24 = [10, 11, 12, 13, 15, 16, 18, 20, 22, 24, 27, 30, 33, 36, 39, 43, 47, 51, 56, 62, 68, 75, 82, 91]


def in_series(ohms, series="E12"):
    lst = E12 if series == "E12" else E24
    if ohms <= 0:
        return False
    exp = math.floor(math.log10(ohms)) - 1
    m = round(ohms / 10 ** exp, 6)
    return any(math.isclose(m, v) for v in lst)


BAND_VALUE = {c: i for i, c in enumerate(COLORS)}
MULT_TEXT = {"silver": "× 0.01", "gold": "× 0.1", "black": "× 1", "brown": "× 10", "red": "× 100",
             "orange": "× 1k", "yellow": "× 10k", "green": "× 100k", "blue": "× 1M", "violet": "× 10M"}
TOL_TEXT = {v: f"± {k}%" for k, v in TOL.items() if v}


def band_label(bands, i):
    """Human label for band i (0-based) of a band list, e.g. 'Orange = 3', 'Brown = × 10', 'Gold = ± 5%'."""
    n = len(bands); c = bands[i]; name = c.capitalize()
    digits = 3 if n == 5 else 2
    if i < digits:
        return f"{name} = {BAND_VALUE[c]}"
    if i == digits:
        return f"{name} = {MULT_TEXT[c]}"
    return f"{name} = {TOL_TEXT[c]}"


# ---------------------------------------------------------------- breadboard builds
BB_HOLE = re.compile(r"^([a-j])(\d+)$")
BB_RAIL = re.compile(r"^(tp|tm|bp|bm)(\d+)$")


def bb_net(name, cols=30):
    """Which connected group a breadboard hole belongs to: a 5-hole strip (column + half) or a whole power rail."""
    m = BB_HOLE.match(name or "")
    if m:
        col = int(m.group(2))
        if not 1 <= col <= cols:
            raise ValueError(f"hole {name}: column out of range 1-{cols}")
        return ("strip", col, "top" if m.group(1) in "abcde" else "bottom")
    m = BB_RAIL.match(name or "")
    if m:
        i = int(m.group(2)) - 1
        if not 0 <= i < cols or i % 6 == 5:
            raise ValueError(f"rail hole {name} does not exist (every 6th rail position is blank)")
        return ("rail", m.group(1))
    raise ValueError(f"unknown hole name '{name}'")


def button_pins(it):
    """A 4-leg push button across the centre gap: legs in e/f of columns col and col+2."""
    col = int(it["col"])
    return [f"e{col}", f"e{col + 2}", f"f{col}", f"f{col + 2}"]


BUTTON_PAIRINGS = ("rows", "cols")


def breadboard_series(c, button_pairs="rows"):
    """Turn a breadboard build (c.battery + c.parts) into a single series loop for solve_circuit.

    Returns (circuit_or_None, errors). Errors: two legs in one hole, a part with both legs in the same group
    (shorted), battery + and - joined (short circuit), parts not forming one series loop from + to -.
    LEDs whose anode faces - are marked reversed.
    A push button's 4 legs are joined inside in 2 pairs; which legs pair up is given by button_pairs:
    "rows" = the two legs on the same side of the gap, "cols" = the two legs across the gap. Builds should be
    checked with both (a correct build uses diagonally opposite legs and works either way).
    """
    errs = []
    if c.get("rail_split"):
        return None, ["breadboard builds with split rails are not supported by the checker"]
    cols = c.get("cols", 30)
    bat = c.get("battery")
    parts = c.get("parts", [])
    if not bat:
        return None, ([] if not parts else ["breadboard parts need a 'battery' {volts, plus, minus} to be checked"])
    used = {}
    parent = {}
    bmode = []

    def find(x):
        parent.setdefault(x, x)
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    def net(h, who):
        if h in used:
            errs.append(f"hole {h} is used twice ({used[h]} and {who})")
        used[h] = who
        return find(bb_net(h, cols))

    try:
        P, N = net(bat["plus"], "battery +"), net(bat["minus"], "battery -")
        elems = []
        for it in parts:
            k = it["kind"]
            if k == "wire":
                a, b = net(it["from"], it["id"]), net(it["to"], it["id"])
                parent[find(a)] = find(b)
            elif k == "resistor":
                elems.append((it, it["from"], it["to"]))
            elif k == "led":
                elems.append((it, it["anode"], it["cathode"]))
            elif k == "button":
                e1, e2, f1, f2 = button_pins(it)
                pairs = ((e1, e2), (f1, f2)) if button_pairs == "rows" else ((e1, f1), (e2, f2))
                ends_b = []
                for a, b in pairs:
                    na, nb = net(a, it["id"]), net(b, it["id"])
                    parent[find(na)] = find(nb)
                    ends_b.append(a)
                bmode.append((it, ends_b[0], ends_b[1]))
            else:
                errs.append(f"breadboard part kind '{k}' is not supported by the checker")
        ends = []
        for it, h1, h2 in elems:
            ends.append((it, net(h1, it["id"]), net(h2, it["id"])))
        for it, h1, h2 in bmode:  # holes already claimed above
            ends.append((it, find(bb_net(h1, cols)), find(bb_net(h2, cols))))
    except (ValueError, KeyError) as e:
        return None, errs + [str(e)]
    P, N = find(P), find(N)
    ends = [(it, find(a), find(b)) for it, a, b in ends]
    if P == N:
        return None, errs + ["battery + and - are joined directly: SHORT CIRCUIT"]
    for it, a, b in ends:
        if a == b:
            errs.append(f"{it['id']}: both legs are in the same connected group, so it is shorted out")
    # walk the single series path from + to -
    chain, cur, left = [], P, list(ends)
    while cur != N:
        nxt = [e for e in left if cur in (e[1], e[2]) and e[1] != e[2]]
        if len(nxt) != 1:
            return None, errs + [("the parts do not close a loop from + to -" if not nxt else
                                  "the build branches; the checker supports one series loop only")]
        it, a, b = nxt[0]
        left.remove(nxt[0])
        comp = dict(it)
        if it["kind"] == "led":
            comp["reversed"] = (b == cur)  # cathode faces + : reversed
        chain.append(comp)
        cur = b if a == cur else a
        if cur == P:
            return None, errs + ["the parts loop back to +"]
    if left:
        errs.append("some parts are not in the loop from + to -: " + ", ".join(e[0]["id"] for e in left))
    circ = {"type": "circuit", "battery": {"kind": "battery", "id": "bb_battery", "volts": bat["volts"]}, "top": chain}
    return circ, errs
