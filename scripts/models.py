"""Pick current Gemini models automatically (old names get retired and return 404).

pick("tts") -> newest model whose name contains "tts"; pick("review") -> newest general "flash"/"pro" text model.
An explicit env var (GEMINI_TTS_MODEL / GEMINI_REVIEW_MODEL) always wins.
"""
import os, re, functools
import requests

BASE = "https://generativelanguage.googleapis.com/v1beta"
SKIP = ("embedding", "image", "imagen", "veo", "live", "native-audio", "robotics", "computer-use", "aqa", "learnlm", "gemma", "nano")


@functools.lru_cache(maxsize=1)
def available():
    key = os.environ["GEMINI_API_KEY"]
    out, token = [], None
    while True:
        r = requests.get(f"{BASE}/models", headers={"x-goog-api-key": key},
                         params={"pageSize": 1000, **({"pageToken": token} if token else {})}, timeout=60)
        r.raise_for_status()
        j = r.json()
        out += [m for m in j.get("models", []) if "generateContent" in m.get("supportedGenerationMethods", [])]
        token = j.get("nextPageToken")
        if not token:
            return out


def _version(name):
    m = re.search(r"gemini-(\d+(?:\.\d+)?)", name)
    return float(m.group(1)) if m else 0.0


def _rank(name, kind):
    n = name.lower()
    if n.endswith("-latest"):            # Google's moving aliases: always current
        return 10000 + (50 if ("flash" in n and "lite" not in n) else 20 if "pro" in n else 0)
    score = _version(n) * 100
    if kind == "tts":
        score += 20 if "flash" in n else 10 if "pro" in n else 0
    else:
        score += 20 if "flash" in n and "lite" not in n else 15 if "pro" in n else 5
    score -= 8 if "preview" in n or "exp" in n else 0
    score -= 30 if re.search(r"-\d{2}-\d{2}$|-\d{4}$|-\d{3}$", n) else 0  # dated snapshots rank below the main alias
    return score


def candidates(kind, preferred=None):
    """All usable models for this job, best first (the caller tries them in order)."""
    env = os.environ.get("GEMINI_TTS_MODEL" if kind == "tts" else "GEMINI_REVIEW_MODEL")
    names = [m["name"].split("/", 1)[1] for m in available()]
    if kind == "tts":
        c = [n for n in names if "tts" in n.lower()]
    else:
        c = [n for n in names if n.lower().startswith("gemini") and "tts" not in n.lower()
             and not any(x in n.lower() for x in SKIP) and "lite" not in n.lower()]
    c = sorted(c, key=lambda n: _rank(n, kind), reverse=True)
    for first in (preferred, env):
        if first:
            c = [first] + [n for n in c if n != first]
    return c


def pick(kind, preferred=None):
    env = os.environ.get("GEMINI_TTS_MODEL" if kind == "tts" else "GEMINI_REVIEW_MODEL")
    if env:
        return env
    names = [m["name"].split("/", 1)[1] for m in available()]
    if preferred and preferred in names:
        return preferred
    if kind == "tts":
        cands = [n for n in names if "tts" in n.lower()]
    else:
        cands = [n for n in names if n.lower().startswith("gemini") and "tts" not in n.lower()
                 and not any(s in n.lower() for s in SKIP)]
    if not cands:
        raise RuntimeError(f"no Gemini {kind} model available to this key (models: {names[:30]})")
    best = sorted(cands, key=lambda n: _rank(n, kind), reverse=True)[0]
    print(f"Gemini {kind} model: {best}")
    return best
