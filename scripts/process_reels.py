"""Run every pending reel through all checks, make both languages, and post only if everything passes.

Usage: python scripts/process_reels.py [--dry] [--no-post] [--approve] [reels/<dir> ...]
  --dry      silent audio, no API calls, no posting (local test)
  --no-post  build and check, but do not send to the portal
  --approve  owner override: post a reel that was held (still requires the code checks to pass)

Order: code checks (+ independent review file) -> Gemini text review -> for each language:
voice -> audio check -> render. Posts English and Malayalam only when every layer passed.
The sheet's Status becomes "Uploaded" after both are accepted by the portal, or "Held: <reason>".
"""
import json, subprocess, sys, traceback
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from post import post  # noqa: E402
from sheet import set_status  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
PY = sys.executable
LANGS = ("en", "ml")


def run(args):
    r = subprocess.run([PY] + args, capture_output=True, text=True)
    print(r.stdout[-4000:], r.stderr[-3000:], sep="")
    return r.returncode == 0, r.stdout + r.stderr


def pending():
    out = []
    for d in sorted((ROOT / "reels").iterdir()):
        if not (d / "reel.json").exists():
            continue
        st = d / "status.json"
        if not st.exists():
            out.append(d); continue
        s = json.loads(st.read_text(encoding="utf-8"))
        # retry only the languages that were not uploaded yet, if the reel passed its checks
        if s.get("status") == "partial":
            out.append(d)
    return out


def first_errors(path, n=3):
    try:
        j = json.loads(Path(path).read_text(encoding="utf-8"))
        errs = j.get("errors") or [f"{i.get('where')}: {i.get('problem')}" for i in j.get("issues", []) if i.get("severity") == "error"]
        return errs[:n]
    except Exception:
        return []


def process(d, dry, no_post, approve):
    reel = json.loads((d / "reel.json").read_text(encoding="utf-8"))
    old = json.loads((d / "status.json").read_text(encoding="utf-8")) if (d / "status.json").exists() else {}
    st = {"at": datetime.now(timezone.utc).isoformat(timespec="seconds"), "layers": {}, "posts": old.get("posts", {})}
    reasons = []

    ok, _ = run([str(ROOT / "scripts/verify.py"), str(d)] + (["--no-review"] if dry else []))
    st["layers"]["code_checks_and_independent_review"] = ok
    if not ok:
        reasons += first_errors(d / "checks/verify.json")
        return finish(d, reel, st, "held", reasons, dry)

    if not dry:
        ok, _ = run([str(ROOT / "scripts/ai_checks.py"), "review", str(d)])
        st["layers"]["gemini_review"] = ok
        if not ok:
            reasons += first_errors(d / "checks/ai_review.json")
            if not approve:
                return finish(d, reel, st, "held", reasons, dry)

    for lang in LANGS:
        if st["posts"].get(lang, {}).get("status") == "uploaded":
            continue
        ok, out = run([str(ROOT / "scripts/tts.py"), str(d), lang] + (["--dry"] if dry else []))
        if not ok:
            reasons.append(f"{lang} voice failed: {out.strip().splitlines()[-1][:200] if out.strip() else ''}")
            return finish(d, reel, st, "failed", reasons, dry)
        if not dry:
            ok, _ = run([str(ROOT / "scripts/ai_checks.py"), "audio", str(d), lang])
            st["layers"][f"audio_check_{lang}"] = ok
            if not ok:
                reasons += [f"{lang} audio: {e}" for e in first_errors(d / f"checks/audio_{lang}.json")]
        ok, out = run([str(ROOT / "scripts/render.py"), str(d), lang])
        if not ok:
            reasons.append(f"{lang} render failed")
            return finish(d, reel, st, "failed", reasons, dry)
    if reasons and not approve:
        return finish(d, reel, st, "held", reasons, dry)
    if dry or no_post:
        return finish(d, reel, st, "rendered", reasons, dry)

    for lang in LANGS:
        if st["posts"].get(lang, {}).get("status") == "uploaded":
            continue
        try:
            st["posts"][lang] = post(d, lang)
        except Exception as e:
            traceback.print_exc()
            st["posts"][lang] = {"status": "failed", "error": str(e)[:300]}
    done = [l for l in LANGS if st["posts"].get(l, {}).get("status") == "uploaded"]
    if len(done) == len(LANGS):
        return finish(d, reel, st, "uploaded", reasons, dry)
    if any(st["posts"].get(l, {}).get("status") == "not_posted" for l in LANGS):
        return finish(d, reel, st, "rendered", ["YKW_API_TOKEN secret not set yet"], dry)
    return finish(d, reel, st, "partial", [f"{l}: {st['posts'].get(l)}" for l in LANGS if l not in done], dry)


def finish(d, reel, st, status, reasons, dry):
    st["status"] = status; st["reasons"] = reasons
    print(f"=== {d.name}: {status} {reasons}")
    if dry:
        return st
    (d / "status.json").write_text(json.dumps(st, ensure_ascii=False, indent=1), encoding="utf-8")
    row = reel.get("sheet_row")
    if row:
        text = {"uploaded": "Uploaded", "held": "Held: " + "; ".join(reasons)[:150],
                "failed": "Failed: " + "; ".join(reasons)[:150], "partial": "Partly uploaded",
                "rendered": "Rendered (not posted)"}[status]
        try:
            set_status(row, text)
        except Exception as e:
            print("could not update the sheet:", e)
    return st


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    dry, no_post, approve = "--dry" in sys.argv, "--no-post" in sys.argv, "--approve" in sys.argv
    dirs = [Path(a).resolve() for a in args] or pending()
    if not dirs:
        print("nothing to do"); return
    bad = False
    for d in dirs:
        try:
            s = process(d, dry, no_post, approve)
            bad |= s["status"] in ("failed",)
        except Exception:
            traceback.print_exc(); bad = True
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
