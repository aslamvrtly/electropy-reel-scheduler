"""Schedule a finished reel on the owner's studio (studio.youknowwhy.co), which posts it to
Instagram, Facebook and YouTube at publish_at.

Env: YKW_API_TOKEN (required), YKW_API_URL (optional, default from config.json portal.url).
Usage: python scripts/post.py reels/<dir> <en|ml>

POST /api/v1/posts, multipart: video, thumbnail, accounts (ids), at, caption, title, ref.
ref = "<reel folder>-<lang>", so a retried run never posts twice (the studio returns the
existing posts with "duplicate": true). 201 = scheduled; "errors" lists refused accounts.
"""
import json, os, sys
from pathlib import Path

import requests

ROOT = Path(__file__).resolve().parent.parent


def post(reel_dir, lang):
    tok = os.environ.get("YKW_API_TOKEN")
    if not tok:
        return {"status": "not_posted", "reason": "YKW_API_TOKEN not set"}
    cfg = json.loads((ROOT / "config.json").read_text(encoding="utf-8"))
    url = os.environ.get("YKW_API_URL") or cfg["portal"]["url"]
    acc = cfg["accounts"][lang]
    reel_dir = Path(reel_dir)
    reel = json.loads((reel_dir / "reel.json").read_text(encoding="utf-8"))
    out = reel_dir / "out" / lang
    caption = (reel["caption"][lang].strip() + "\n\n" + " ".join(reel["hashtags"][lang])).strip()
    if len(caption) > 2200:
        raise ValueError(f"caption is {len(caption)} characters (max 2200)")
    data = {"accounts": ",".join(acc["portal_accounts"]), "at": reel["publish_at"], "caption": caption,
            "title": reel["title"][lang][:100], "privacy": "public", "share_to_feed": "true",
            "ref": f"{reel_dir.name}-{lang}"}
    with open(out / "reel.mp4", "rb") as v, open(out / "thumbnail.jpg", "rb") as t:
        r = requests.post(url, headers={"Authorization": f"Bearer {tok}", "Idempotency-Key": data["ref"]},
                          data=data, files={"video": ("reel.mp4", v, "video/mp4"),
                                            "thumbnail": ("thumbnail.jpg", t, "image/jpeg")}, timeout=900)
    print(f"studio [{lang}] replied", r.status_code, r.text[:500])
    if r.status_code not in (200, 201):
        raise RuntimeError(f"studio {r.status_code}: {r.text[:300]}")
    body = r.json()
    posts = [{k: p.get(k) for k in ("id", "platform", "username", "status", "at_iso", "error")} for p in body.get("posts", [])]
    errors = body.get("errors") or []
    bad = [p for p in posts if p.get("status") in ("failed",)]
    if errors or bad or len(posts) < len(acc["portal_accounts"]):
        # some accounts were refused: report as failed so the run shows it (the ref keeps retries safe)
        return {"status": "failed", "error": f"refused: {errors or bad}", "posts": posts}
    return {"status": "uploaded", "duplicate": bool(body.get("duplicate")), "posts": posts}


if __name__ == "__main__":
    print(post(sys.argv[1], sys.argv[2]))
