"""Google Sheet bridge through a small Apps Script web app (apps-script/Code.gs). Free, no Google Cloud project.

Env: SHEET_WEBAPP_URL, SHEET_TOKEN
  python scripts/sheet.py pull                 -> writes schedule.json (all rows: date, topic, post time, status)
  python scripts/sheet.py status <row> <text>  -> sets the Status cell of that row
"""
import json, os, re, sys
from datetime import datetime, timezone
from pathlib import Path

import requests

ROOT = Path(__file__).resolve().parent.parent
DATE_FORMATS = ["%Y-%m-%d", "%d/%m/%Y", "%d-%m-%Y", "%d.%m.%Y", "%d %b %Y", "%d %B %Y", "%b %d, %Y", "%B %d, %Y", "%m/%d/%Y"]


def norm_date(s):
    s = str(s).strip()
    for f in DATE_FORMATS:
        try:
            return datetime.strptime(s, f).strftime("%Y-%m-%d")
        except ValueError:
            pass
    return s


def norm_time(s, default="19:00"):
    s = re.sub(r"\b(IST|HRS?|HOURS?)\b", "", str(s or "").upper()).replace(".", ":").strip()
    s = re.sub(r"\s+", " ", s)
    if not s:
        return default
    m = re.match(r"^(\d{1,2})(?::(\d{2}))?(?::\d{2})?\s*(AM|PM|A M|P M)?$", s)
    if not m:
        return default
    h, mi, ap = int(m.group(1)), int(m.group(2) or 0), m.group(3)
    ap = (ap or "").replace(" ", "") or None
    if ap == "PM" and h < 12:
        h += 12
    if ap == "AM" and h == 12:
        h = 0
    return f"{h:02d}:{mi:02d}"


def call(method, **kw):
    url, tok = os.environ.get("SHEET_WEBAPP_URL"), os.environ.get("SHEET_TOKEN", "")
    if not url:
        raise RuntimeError("SHEET_WEBAPP_URL not set")
    if method == "GET":
        r = requests.get(url, params={"token": tok, "action": "rows"}, timeout=60)
    else:
        r = requests.post(url, data=json.dumps({"token": tok, **kw}), headers={"Content-Type": "text/plain"}, timeout=60)
    r.raise_for_status()
    j = r.json()
    if not j.get("ok"):
        raise RuntimeError(f"sheet error: {j}")
    return j


def pull():
    cfg = json.loads((ROOT / "config.json").read_text(encoding="utf-8"))
    j = call("GET")
    rows = []
    for r in j["rows"]:
        if not str(r.get("topic", "")).strip():
            continue
        rows.append({"row": r["row"], "date": norm_date(r.get("date", "")), "topic": str(r["topic"]).strip(),
                     "post_time": norm_time(r.get("post_time"), cfg["default_post_time"]),
                     "status": str(r.get("status", "")).strip()})
    for i, r in enumerate(rows):
        r["chapter"] = i + 1
    ov = cfg.get("post_time_override") or {}
    if ov.get("time"):
        # owner's fixed posting time for both pages, overriding the sheet from ov["from"] (YYYY-MM-DD) on
        for r in rows:
            if r["date"] and r["date"] >= ov.get("from", ""):
                r["post_time"] = ov["time"]
    if j.get("headers"):
        print("sheet headers:", j["headers"])
    if rows and all(not str(r.get("post_time", "")).strip() for r in j["rows"] if str(r.get("topic", "")).strip()):
        print("::warning::no post time found in the sheet; using default", cfg["default_post_time"])
    new = {"rows": rows}
    p = ROOT / "schedule.json"
    old = json.loads(p.read_text(encoding="utf-8")) if p.exists() else {}
    new["synced_at"] = datetime.now(timezone.utc).isoformat(timespec="seconds")  # every sync, so freshness is visible
    p.write_text(json.dumps(new, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"schedule.json: {len(rows)} rows" + ("" if old.get("rows") != rows else " (unchanged)"))


def set_status(row, text):
    if not os.environ.get("SHEET_WEBAPP_URL"):
        print("SHEET_WEBAPP_URL not set: status not written"); return False
    call("POST", action="status", row=int(row), status=text)
    print(f"sheet row {row}: {text}")
    return True


if __name__ == "__main__":
    if sys.argv[1] == "pull":
        pull()
    else:
        set_status(sys.argv[2], " ".join(sys.argv[3:]))
