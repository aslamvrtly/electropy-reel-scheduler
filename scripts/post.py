"""Send a finished reel to Aslam's portal, which schedules it on Instagram, YouTube and Facebook.

Env: PORTAL_API_URL, PORTAL_API_TOKEN.  Usage: python scripts/post.py reels/<dir> <en|ml>
Request: POST PORTAL_API_URL  (Authorization: Bearer PORTAL_API_TOKEN), multipart/form-data:
  video        out/<lang>/reel.mp4  (H.264/AAC, 1080x1920)
  thumbnail    out/<lang>/thumbnail.jpg (1080x1920)
  account      config accounts.<lang>.portal_account  (e.g. electropy_ / electropy.malayalam)
  platforms    comma list, e.g. instagram,youtube,facebook
  title        YouTube title
  caption      caption + hashtags
  publish_at   ISO 8601 with offset, e.g. 2026-12-06T19:00:00+05:30
Expects a 2xx reply (JSON preferred, e.g. {"id": "...", "status": "scheduled"}).
NOTE: field names are a placeholder until the portal's real API details are filled in (see README).
"""
import json, os, sys
from pathlib import Path

import requests

ROOT = Path(__file__).resolve().parent.parent


def post(reel_dir, lang):
    url = os.environ.get("PORTAL_API_URL")
    if not url:
        return {"status": "not_posted", "reason": "PORTAL_API_URL not set"}
    cfg = json.loads((ROOT / "config.json").read_text(encoding="utf-8"))
    acc = cfg["accounts"][lang]
    reel = json.loads((Path(reel_dir) / "reel.json").read_text(encoding="utf-8"))
    out = Path(reel_dir) / "out" / lang
    caption = reel["caption"][lang].strip() + "\n\n" + " ".join(reel["hashtags"][lang])
    data = {"account": acc["portal_account"], "platforms": ",".join(acc["platforms"]),
            "title": reel["title"][lang], "caption": caption, "publish_at": reel["publish_at"]}
    with open(out / "reel.mp4", "rb") as v, open(out / "thumbnail.jpg", "rb") as t:
        r = requests.post(url, headers={"Authorization": f"Bearer {os.environ.get('PORTAL_API_TOKEN', '')}"},
                          data=data, files={"video": ("reel.mp4", v, "video/mp4"),
                                            "thumbnail": ("thumbnail.jpg", t, "image/jpeg")}, timeout=900)
    print(f"portal [{lang}] replied", r.status_code, r.text[:300])
    r.raise_for_status()
    try:
        body = r.json()
    except ValueError:
        body = r.text[:300]
    return {"status": "uploaded", "response": body}


if __name__ == "__main__":
    print(post(sys.argv[1], sys.argv[2]))
