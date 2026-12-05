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


def shrink(out, limit_mb):
    """Two-pass H.264 to fit limit_mb together with the thumbnail (flat graphics compress well)."""
    import subprocess
    src, dst = out / "reel.mp4", out / "reel_small.mp4"
    dur = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(src)],
                               capture_output=True, text=True).stdout.strip())
    budget = limit_mb * 1e6 - (out / "thumbnail.jpg").stat().st_size - 60e3      # bytes left for the video
    total_kbps = budget * 8 / dur / 1000
    a_kbps = 96
    v_kbps = max(250, int(total_kbps - a_kbps - 20))
    base = ["ffmpeg", "-y", "-hide_banner", "-loglevel", "error", "-i", str(src), "-c:v", "libx264", "-preset", "medium",
            "-b:v", f"{v_kbps}k", "-pix_fmt", "yuv420p"]
    subprocess.run(base + ["-pass", "1", "-passlogfile", str(out / "x264"), "-an", "-f", "mp4", "/dev/null"], check=True)
    subprocess.run(base + ["-pass", "2", "-passlogfile", str(out / "x264"), "-c:a", "aac", "-b:a", f"{a_kbps}k",
                           "-movflags", "+faststart", str(dst)], check=True)
    print(f"re-encoded to {dst.stat().st_size / 1e6:.2f} MB (video {v_kbps} kbps)")
    return dst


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
    def send(video):
        with open(video, "rb") as v, open(out / "thumbnail.jpg", "rb") as t:
            return requests.post(url, headers={"Authorization": f"Bearer {tok}", "Idempotency-Key": data["ref"]},
                                 data=data, files={"video": ("reel.mp4", v, "video/mp4"),
                                                   "thumbnail": ("thumbnail.jpg", t, "image/jpeg")}, timeout=900)
    r = send(out / "reel.mp4")
    print(f"studio [{lang}] replied", r.status_code, r.text[:500])
    if r.status_code == 413:
        # the studio's proxy accepts at most ~5 MB per request: re-encode to fit, then retry once
        small = shrink(out, limit_mb=4.7)
        r = send(small)
        print(f"studio [{lang}] (smaller copy, {small.stat().st_size / 1e6:.1f} MB) replied", r.status_code, r.text[:500])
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
