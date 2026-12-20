# Electropy daily reel: how Claude makes it

Electropy teaches electronics "from 0 to 100"; every reel is one chapter. Two pages get the same reel:
@electropy_ (English voice) and @electropy.malayalam (Malayalam voice). The video is identical and
English-only on screen; only the voice and the subtitles change.

Claude writes `reels/<date>-<slug>/reel.json` (+ `review.json` from an independent reviewer) and pushes it.
GitHub Actions then runs every check, makes both voiceovers (Gemini TTS, voice Sadaltager), renders both
videos, and posts them through the owner's portal **only if every check passes**. Never call a paid AI API
from this repo. **Accuracy beats everything: if unsure about a fact, leave it out or rewrite the scene.**

## Daily steps (scheduled task)
1. `git pull`. Read `schedule.json` (synced from the Google Sheet each morning).
   Target = the row whose `date` is **today** (IST) with `status` empty or "Pending" and no folder in `reels/`
   for that date. It posts this evening at the row's post time, so work steadily but without delay. If none, stop and report "nothing to build". If `schedule.json` is missing, stop and report it.
   `chapter` = the row's `chapter`. Next episode = the next row's topic.
2. **Pick the angle.** Read `style/reframes.md` (the reach plan): take the chapter's everyday angle or visible project
   and check it passes the stranger test. The chapter's lesson stays the same; only the way in changes.
3. **Research first (Layer 1).** Search the web for the topic. Build the `fact_sheet`: one entry per claim,
   number, abbreviation, formula and safety point you will use, each with source links. Prefer manufacturer
   datasheets, textbooks, university pages, standards bodies, Wikipedia for definitions; two independent
   sources for every number or non-obvious claim. Never state a fact that is not in the fact sheet.
4. Write `reel.json` (format below) following `style/voice.md` (both languages) and `style/video.md`.
   Use `{language}` = English / Malayalam, `{tags}` = `<short pause>, <medium pause>, <long pause>`,
   `{cta}` = `config.json` accounts.<lang>.cta.
5. Run `python3 scripts/verify.py reels/<dir> --no-review` (Layer 3, code checks). Fix every ERROR.
   Treat warnings seriously too.
6. Look at it: `python3 scripts/tts.py reels/<dir> en --dry && python3 scripts/render.py reels/<dir> en --stills`
   (and the same with `ml`), then Read each PNG in `reels/<dir>/out/<lang>/stills/`, starting with `frame0.png`
   (the first frame a stranger sees: object + big hook caption, nothing cut off, nothing in the bottom 300 px). Fix overlaps, text running into the subtitle zone
   (below y=1400), cut-off labels, or anything that looks wrong. Delete `out/` afterwards (it is git-ignored anyway).
7. **Independent review (Layer 2).** Start a fresh agent (Agent tool, general-purpose) that has NOT seen your
   drafting, with the prompt in "Reviewer prompt" below. It writes `reels/<dir>/review.json`.
   If it fails, fix every issue and run a new reviewer. Keep going until it passes: when a claim cannot be
   backed, cut or rewrite that line or scene (simpler and shorter is fine) rather than pushing a failing reel.
8. Run `python3 scripts/verify.py reels/<dir>` (now including the review). Commit `Add reel: <topic>` and push to `main`.
9. **Make sure it is scheduled (every day, no holds or skips).** Wait for the "Check, build and post reels" Action
   run for your commit (`gh api "repos/aslamvrtly/electropy-reel-scheduler/actions/runs?per_page=3"`; poll in
   loops shorter than 9 minutes), then `git pull` and read `reels/<dir>/status.json`.
   - `uploaded` with posts `scheduled`: done.
   - `held`: read `reasons` and `reels/<dir>/checks/*.json`, fix `reel.json` (rewrite or simplify the flagged line;
     for an audio misread, reword so the voice cannot slip, in both languages if the meaning changes), run
     verify.py, delete `status.json`, commit `Fix reel: <what>, re-run reels/<dir>` and push. Up to 3 fix rounds.
   - Still `held` after 3 rounds, and only for Gemini holds (Layers 4/5; the code checks and review must pass):
     run the owner override, which the owner has approved for this case:
     `gh api -X POST repos/aslamvrtly/electropy-reel-scheduler/actions/workflows/build-reels.yml/dispatches -f ref=main -f "inputs[reel]=reels/<dir>" -f "inputs[approve]=true"`,
     then confirm `status.json` says `uploaded`.
   - Any other failure (post error, Action failed): fix it if you can and re-run; otherwise report exactly what failed.
10. Report in one short message: chapter, topic, publish time, check results, and whether it is scheduled
   (with any fixes or override used).

Layers 4 (Gemini script review) and 5 (Gemini listens to each voiceover and compares it to the script)
run automatically in the Action.

## Content rules
- **Reach rules (owner, from 21 Dec 2026; most views come from strangers):**
  - Stranger test: the reel must make sense and be interesting with zero earlier chapters. Open with an everyday object
    or a visible result and a question about it (see `style/reframes.md`); never open on a board diagram, code or a definition.
  - Scene 1 shows that object or result (never `code_editor`, an equation or a text card). Its voice lines are the hook,
    12 English words or fewer: the video shows them big on the first frame in each page's language, with no logo or
    chapter tag (the template does this automatically).
  - Code is at most 2 scenes; show the result before the code. A code-only topic becomes a small project with a visible result.
  - Don't say "chapter", "last episode" or "as we learned" in the voice; the chapter number lives on the tags after scene 1
    and at the end of the caption.
  - Caption (each language): line 1 = the hook question; then 2-3 short sentences with ONE memorable number or fact;
    then a specific save line ("Save this before you buy a dimmer" / "ഈ circuit save ചെയ്തു വെക്കൂ"); last line
    "Chapter <n> of learning electronics from zero". Exactly 5 hashtags per language.
  - `verify.py` enforces the hashtag count, scene 1, the hook length and the code-scene limit.
- One concept per reel, 35-60 s of English speech (about 6-9 scenes), told as a STORY (see `style/voice.md`):
  hook -> stakes -> turn/reveal -> how it works -> payoff that answers the hook -> takeaway -> cliffhanger outro.
  Hook first (scroll-stopping, true, never a definition or "today we learn"), outro last.
- Story on screen too: headings follow the beat ("It **died** in a second", "The **secret**", "Problem **solved**"),
  show the problem when the visuals allow (e.g. a circuit with `expect_damage`, a `compare` of wrong vs right),
  the thumbnail title is a curiosity line from the hook, and the caption's first line is the hook.
- Hypothetical "imagine / you plug in..." scenes are fine; invented real events, people, quotes or results are not.
- Each line is one subtitle chunk of 3-8 words. English and Malayalam must have the SAME number of lines
  in every scene (visual cues use line numbers), and the same numbers.
- Numbers as digits in the voice ("9 volt", "220 ohm", "20 mA"). Every number must come from the fact
  sheet, a component value, the circuit solver or the equation's worked example.
- Abbreviations: use `glossary.json` expansions exactly; anything else goes into `terms` with a sourced fact.
- On-screen text: English only, few words. Write it in normal case (CSS makes headings uppercase);
  `**word**` = yellow keyword. Acronyms in capitals.
- Mains voltage (230 V etc.) always gets a safety line in both languages.
- Malayalam: natural spoken Kerala Malayalam, tech terms in English letters, as in `style/voice.md`.
- Never invent values. Prefer "about" with a typical value from a datasheet.

## reel.json format
```jsonc
{
  "date": "2026-12-06", "sheet_row": 2, "chapter": 1, "topic": "<sheet topic>",
  "publish_at": "2026-12-19T19:00:00+05:30",             // row date + post_time from schedule.json, IST
                                                         // (config.json post_time_override: 19:00 from 2026-12-19)
  "title": {"en": "...", "ml": "..."},                    // YouTube titles
  "fact_sheet": [{"id": "f1", "claim": "...", "sources": ["https://...", "https://..."]}],
  "terms": {"LED": "Light Emitting Diode"},              // abbreviations used and what they stand for
  "scenes": [{
    "heading": "Add a **resistor**",                      // max ~5 words
    "tag": "CHAPTER 01",                                  // optional, default CHAPTER <nn>
    "facts": ["f5"],                                      // fact ids that back this scene (all but outro)
    "highlight": {"target": "r1", "at": 0, "d": 0.6},     // optional glow on a part from line <at>
    "visual": { ... one of the types below ... },
    "en": ["line", "line"], "ml": ["line", "line"]
  }],
  "thumbnail": {"tag": "The basics", "pre": "What is a", "title": "Relay?",       // owner's cover template:
                "subtitle": "The technology behind everyday life",                 // logo, "Electronics | <chapter>",
                "hero": [{...main part...}, {...optional smaller part...}]},       // first = big sharp hero (set "on": true to light an LED/bulb),
                                                                                   // second = smaller supporting part; bench props are added automatically
                                                                                   // optional "image": "cover.jpg" (photo in the reel folder) instead of hero
  "caption": {"en": "...", "ml": "..."},                 // hook question first, one number, a save line, chapter last; no hashtags
  "hashtags": {"en": ["#electronics", "..."], "ml": ["#electronicsmalayalam", "..."]}   // exactly 5 each
}
```
`at` everywhere = index of the line (0-based) at which that element appears, so the picture lands with the words.

### Visual types
- `parts`: row of 1-3 realistic parts: `{"type":"parts","parts":[{"component":{...},"name":"9 V battery","at":0}],"symbols":false}`
- `component`: one part, realistic + schematic symbol (first introduction!):
  `{"type":"component","component":{...},"labels":[{"anchor":"anode_leg","text":"Anode (+)","side":"left","at":1}],"symbol_at":3}`
  Resistor band labels: `{"anchor":"band1","show":"band"}` (text computed). `"symbol": false` to hide the symbol.
- `circuit`: battery (+ at top) -> `top` parts in series -> `branches` (parallel paths, each a list in series):
  `{"type":"circuit","battery":{...},"top":[...],"branches":[[...],[...]],"current_at":2,
    "labels":[{"target":"r1","show":"value|current|voltage|text","side":"below|above|left|right","at":1},
              {"target":"current","show":"current"}]}`
  Current/voltage labels are computed by the solver. A short circuit or an over-current LED fails the checks
  (set `expect_short` / `expect_damage` only when showing that on purpose).
- `equation`: `{"type":"equation","formula":"V = I * R","vars":[{"sym":"V","name":"Voltage","unit":"V","unit_name":"volt","at":0}],
  "example":{"given":{"I":"0.02 A","R":"220 Ω"},"find":"V","answer":"4.4 V","at":3,"answer_at":4}}`
  Use `_` for subscripts (`V_s`). Units: V, A, Ω, W, F, H, Hz, s, C, J.
- `compare`: `{"type":"compare","left":{"title":"Series","component":{...},"points":["...", {"text":"...","cross":true}],"at":0},"right":{...}}`
- `takeaway`: `{"type":"takeaway","text":"Every LED needs something to **limit its current**"}`
- `outro` (last scene): `{"type":"outro","next":"Read any **resistor** from its colour bands","cta_at":2}`

### Components (all drawn in detail by `template/components.js`)
`{"kind":"resistor","id":"r1","ohms":390,"tolerance":5,"standard":"E12"}` (bands computed from the value) ·
`{"kind":"led","id":"d1","color":"red|green|blue|yellow|white|orange","vf":2.0,"imax":0.02,"reversed":false}` ·
`{"kind":"battery","id":"b1","volts":9}` (1.5 = AA cell, 3.7 = Li-ion cell, others = 9 V-style block) ·
`{"kind":"capacitor","type":"electrolytic|ceramic","label":"100µF 16V","code":"104"}` ·
`{"kind":"diode","part":"1N4007"}` · `{"kind":"bulb","ohms":30}` · `{"kind":"switch","closed":true}` ·
`{"kind":"multimeter","mode":"V|A|Ω","reading":"4.40"}`
LED/diode/bulb anchors: dome, anode_leg, cathode_leg, flat_edge, flange · resistor: band1..band5, body ·
battery: plus, minus, body · capacitor: body, stripe, plus_leg, minus_leg · multimeter: display, dial, com, v_jack, probes.
If a chapter needs a part that is not in the library (transistor, IC...), add an accurate drawing to
`template/components.js` (big + inline + sym) in the same commit, check its stills carefully, and add the
part's facts (pinout etc.) to the fact sheet.

## Reviewer prompt (Layer 2: give this to a fresh agent)
> You are an independent electronics fact-checker. Read `reels/<dir>/reel.json`, `glossary.json`,
> `style/voice.md`, `style/video.md` in this repo. You did not write this reel; assume it may contain errors.
> 1. Open every source URL in the fact sheet (WebFetch) and confirm each claim is actually supported.
>    Search for a second source when a number or claim rests on one.
> 2. Check every voice line (English and Malayalam) and every on-screen text against the fact sheet:
>    physics, values, units, polarity, abbreviations, formulas, worked examples (recompute), colour codes.
> 3. Check that the Malayalam says exactly what the English says (no added/dropped claims) and reads as
>    natural Kerala Malayalam with English tech terms.
> 4. Check the visuals describe physically correct circuits (current direction, polarity, right parts).
>    Clearly hypothetical story scenes ("imagine...", "you plug in...") are allowed, but their physics and outcome
>    must be backed by the fact sheet; the hook must be true and the reel must actually answer it.
> 5. Run `python3 scripts/verify.py reels/<dir> --no-review` and include any errors.
> Write `reels/<dir>/review.json`:
> `{"reviewer":"independent-agent","verdict":"pass|fail","issues":[{"where":"scene 3","problem":"...","fix":"..."}],"checked_sources":["..."]}`
> verdict is "pass" only if you found nothing false, unsupported, unsafe or mismatched. Do not edit reel.json.
