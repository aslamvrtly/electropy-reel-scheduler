# Electropy reel scheduler

Daily, fully automatic electronics reels for **@electropy_** (English) and **@electropy.malayalam** (Malayalam),
posted to Instagram, YouTube and Facebook through your own portal. Free to run: Claude (scheduled task on your
plan), GitHub Actions (free minutes), Gemini free tier (voice + checks), Apps Script (sheet).

```
04:30 IST  GitHub Action      Google Sheet -> schedule.json
~05:52 IST Claude (scheduled) research -> fact sheet -> EN + ML script -> animation data -> code checks
                              -> independent reviewer -> push reels/<today>-<slug>/ (posts this evening)
on push    GitHub Action      code checks -> Gemini review -> Gemini voice (EN, ML, Sadaltager)
                              -> Gemini listens to each voice -> render 2 videos + thumbnails
                              -> portal (only if every layer passed) -> Sheet Status = "Uploaded" / "Held: why"
```

## Five fact-check layers (a reel posts only if all pass)
1. **Sourced fact sheet**: every claim, number, abbreviation and formula has links, written before the script.
2. **Independent reviewer**: a separate Claude agent opens the sources and checks every line, both languages.
3. **Code checks** (`scripts/verify.py`): every number traced to the fact sheet or computed (circuit solver,
   equation solver, 1 % tolerance); English and Malayalam say the same numbers; equations matched to known laws,
   dimensionally balanced, worked example recomputed; abbreviation expansions vs `glossary.json`; resistor bands
   computed from the value (and spoken colours checked); standard E12/E24 values; short circuits, reversed lit
   LEDs and over-current LEDs rejected; on-screen text English only; mains voltage needs a safety line.
4. **Gemini review**: a second model checks the whole reel against the fact sheet.
5. **Audio check**: Gemini listens to each generated voiceover and compares it with the script (wrong numbers,
   skipped words, tags read aloud, mispronounced terms).

If any layer fails, the reel is **held**: nothing is posted, the sheet shows `Held: <reason>`, and the video
is downloadable from the Action run so you can look. To post a held reel anyway (only layers 4-5 can be
overridden; code checks never can): Actions -> "Check, build and post reels" -> Run workflow -> reel folder + approve.

## Setup (once)
1. **Google Sheet**: headers in row 1: `Date | Topic | Post Time | Status`. Extensions -> Apps Script -> paste
   `apps-script/Code.gs` -> Save. Project Settings -> Script properties -> `TOKEN` = a long random password.
   Deploy -> New deployment -> Web app -> Execute as **Me**, access **Anyone** -> copy the URL.
   Status: leave it empty or "Pending" for reels still to make; the automation writes Uploaded / Held / Failed.
2. **GitHub secrets** (repo Settings -> Secrets and variables -> Actions):
   `GEMINI_API_KEY`, `SHEET_WEBAPP_URL`, `SHEET_TOKEN`, `YKW_API_TOKEN` (make it in your studio: API page).
   Optional variables: `GEMINI_TTS_MODEL`, `GEMINI_REVIEW_MODEL` (to switch models without code changes).
3. **Studio**: `scripts/post.py` schedules each language on studio.youknowwhy.co (`/api/v1/posts`) to its 3
   accounts by id (see `config.json`). `ref` = reel folder + language, so a re-run never posts twice.
   Your studio server must be running at post time. YouTube's free quota is about 6 uploads a day (this uses 2).
4. Run "Sync topics from Google Sheet" once by hand to create `schedule.json`.

Until `YKW_API_TOKEN` is set, reels are checked and rendered but not posted (Status: `Rendered (not posted)`).

## Local test
```
pip install -r requirements.txt && python -m playwright install chromium
python scripts/verify.py reels/<dir> --no-review
python scripts/process_reels.py --dry reels/<dir>      # silent audio, no API calls, both languages
python scripts/render.py reels/<dir> en --stills        # one PNG per scene + thumbnail
```

## Files
`CLAUDE.md` daily instructions + reel format · `style/` your video and voice style · `config.json` accounts,
voice, models · `glossary.json` correct abbreviation expansions · `template/` video template and component library ·
`scripts/` checks, voice, render, posting, sheet.
