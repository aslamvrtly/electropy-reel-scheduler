"""Render one language: out/<lang>/reel.mp4 + out/<lang>/thumbnail.jpg

Needs out/<lang>/voice.wav + timings.json from tts.py.
Usage: python scripts/render.py reels/<dir> <en|ml> [--stills]   (--stills: only PNGs of each scene)
"""
import json, os, shutil, subprocess, sys
from pathlib import Path

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parent))
from prepare import build, thumb_data  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
FPS = int(os.environ.get("REEL_FPS", "30"))


def launch(p):
    try:
        return p.chromium.launch()
    except Exception:
        exe = os.environ.get("CHROME_PATH") or shutil.which("google-chrome") or shutil.which("chromium")
        return p.chromium.launch(executable_path=exe)


def open_page(p, data):
    browser = launch(p)
    page = browser.new_page(viewport={"width": 1080, "height": 1920}, device_scale_factor=1)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.add_init_script("window.REEL = " + json.dumps(data, ensure_ascii=False) + ";")
    page.goto((ROOT / "template" / "reel.html").as_uri())
    page.evaluate("document.fonts.ready")
    page.wait_for_timeout(300)
    if errors:
        raise RuntimeError("template error: " + "; ".join(errors))
    return browser, page


def render_cover(p, reel_dir, reel, path):
    """Cover in the owner's template (template/thumbnail.html), same for both languages."""
    browser = launch(p)
    page = browser.new_page(viewport={"width": 1080, "height": 1920})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.add_init_script("window.THUMB = " + json.dumps(thumb_data(reel, reel_dir), ensure_ascii=False) + ";")
    page.goto((ROOT / "template" / "thumbnail.html").as_uri())
    page.evaluate("document.fonts.ready"); page.wait_for_timeout(400)
    if errors:
        raise RuntimeError("thumbnail template error: " + "; ".join(errors))
    page.screenshot(path=str(path), type="jpeg" if str(path).endswith(".jpg") else "png", **({"quality": 88} if str(path).endswith(".jpg") else {}))
    browser.close()


def main():
    reel_dir, lang = Path(sys.argv[1]).resolve(), sys.argv[2]
    stills = "--stills" in sys.argv
    cfg = json.loads((ROOT / "config.json").read_text(encoding="utf-8"))
    reel = json.loads((reel_dir / "reel.json").read_text(encoding="utf-8"))
    out = reel_dir / "out" / lang
    tim = json.loads((out / "timings.json").read_text())
    data = build(reel, lang, tim, cfg)
    total = tim["total"]; frames = int(total * FPS)
    with sync_playwright() as p:
        browser, page = open_page(p, data)
        if stills:
            (out / "stills").mkdir(exist_ok=True)
            page.evaluate("renderAt(0)")   # the very first frame: what a scrolling stranger sees
            page.screenshot(path=str(out / "stills" / "frame0.png"))
            for i, sc in enumerate(tim["scenes"]):
                t = sc["end"] - 0.4 if i < len(tim["scenes"]) - 1 else total - 0.2
                page.evaluate(f"renderAt({t:.3f})")
                page.screenshot(path=str(out / "stills" / f"scene{i + 1:02d}.png"))
            browser.close()
            render_cover(p, reel_dir, reel, out / "stills" / "thumbnail.png")
            print("stills in", out / "stills"); return
        browser.close()
        render_cover(p, reel_dir, reel, out / "thumbnail.jpg")
        browser, page = open_page(p, data)
        mp4 = out / "reel.mp4"
        ff = subprocess.Popen([
            "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
            "-f", "image2pipe", "-framerate", str(FPS), "-c:v", "mjpeg", "-i", "-",
            "-i", str(out / "voice.wav"),
            "-c:v", "libx264", "-preset", "veryfast", "-crf", "19", "-pix_fmt", "yuv420p", "-r", str(FPS),
            "-af", "loudnorm=I=-15:TP=-1.5:LRA=11", "-c:a", "aac", "-b:a", "192k", "-ar", "48000",
            "-shortest", "-movflags", "+faststart", str(mp4)], stdin=subprocess.PIPE)
        for i in range(frames):
            page.evaluate(f"renderAt({i / FPS:.4f})")
            ff.stdin.write(page.screenshot(type="jpeg", quality=93))
            if i % (FPS * 10) == 0:
                print(f"[{lang}] frame {i}/{frames}", flush=True)
        ff.stdin.close(); ff.wait()
        browser.close()
    if ff.returncode:
        sys.exit("ffmpeg failed")
    print("wrote", mp4)


if __name__ == "__main__":
    main()
