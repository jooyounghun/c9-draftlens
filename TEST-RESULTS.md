# C9 DraftLens — Test Results

Tested 2026-12-10. The app is a static single-page app (HTML/CSS/JS, no
framework, no login, deterministic demo state, resets on refresh).

## Unit tests — 29 passed, 0 failed

```
node --test tests/fearless.test.js tests/draft.test.js tests/tendencies.test.js
29 passed, 0 failed
```

Breakdown:

| File | Tests | What it covers |
|---|---|---|
| `tests/fearless.test.js` | 8 | 20-action draft sequence (10 bans + 10 picks); game 1 nothing locked; Full Fearless locks game-1 picks for BOTH teams in game 2 (with the exact reason string); bans do NOT carry over; pool shrink 10/game (BO5 game 5 = 40 locked + 10 bans = 50 unavailable); Soft Fearless locks only for the picking team and follows the TEAM (not the side) across side swaps; Fearless off; series formats |
| `tests/draft.test.js` | 10 | Full 20-action game completes in standard order; no duplicate pick/ban within a game; undo reverses the last action; resetGame clears only the current game; Full Fearless blocks game-1 picks (and bans of them) in game 2; Soft Fearless lets the opponent pick your game-1 champion; series ends at 2 wins in BO3 with the winner recorded by TEAM NAME (not side — this caught a real bug: win counting compared sides across games, which undercounts after side swaps); resetSeries restores game-1 sides; finishGame before the draft is done fails |
| `tests/tendencies.test.js` | 11 | Pick/ban rates divide by team games; top-N sorting; pool depth; first-pick priority; later-game risers (Rell 0% G1 → later); how-to-win cards are data-backed with numeric evidence; empty team yields no cards; win-rate estimate averages champion rates with 50% for empty slots and caps tiny-sample champions at league average (this caught a real bug: unpicked slots were not contributing their 50%); no-picks returns null; pct formatting |

Bugs found and fixed during testing:
1. **Win counting compared sides, not teams** (`draft.js`): after the side swap between games, a team winning as red in game 2 was not credited. Fixed to count by `winnerName`.
2. **Soft Fearless locked by side, not team** (`fearless.js`): the lock key followed the side, so after a side swap the wrong team was locked. Fixed to key by team NAME; pick history now records `blueTeam`/`redTeam` per game.
3. **Win-rate estimate dropped unpicked slots** (`tendencies.js`): the mean divided by 5 but only summed picked slots. Fixed to add 50% per unpicked slot.
4. **Within-game pick uniqueness** (`draft.js`): a champion picked by blue could be picked by red in the same game. Fixed — picks are unique per game, and picked champions can't be banned later in the same game (and vice versa).

## Fearless Draft rule semantics — verified 2026-12-10

Sources: worldgamecommunity.com Fearless explainer, blog.loltheory.gg (Full vs Soft), clip.dor.gg 2026 rules guide, gpadtester.net First Stand primer — all consistent:
- **Full (Hard) Fearless is the 2025–26 standard** in all tier-1 leagues (LCK, LEC, LTA, LCS), First Stand, MSI, Worlds 2025 & 2026. A champion picked in an earlier game cannot be picked again by EITHER team for the rest of the series.
- **Bans do NOT carry over.** Each game has the normal 10 fresh bans (5 per team). A champion banned but never picked is available next game.
- Pool shrink: 10 locked after Game 1, 20 after Game 2, 30 after Game 3, 40 after Game 4 (+10 fresh bans per game = 50 unavailable in Game 5).
- Soft Fearless (only the picking team loses the champion) was an LPL 2024 variant, not the current standard. Supported in the app as a configurable option.
- Rules reset when the series ends; Fearless never applies to Bo1.
- Standard 20-action tournament draft sequence implemented and unit-tested (ban 3+3, pick 3+3, ban 2+2, pick 2+2).

## Champion data — verified

- Riot Data Dragon latest version checked 2026-12-10: **16.24.1**.
- `data/champions.json`: 173 champions (id, name, roles) from the official CDN file; icons load from `https://ddragon.leagueoflegends.com/cdn/16.24.1/img/champion/{id}.png`.

## BLOCKED — GRID data processing stopped by an execution-risk check (RESOLVED 2026-12-10, see update below)

The GRID starter repo clone (`git clone --filter=blob:none --sparse ...`,
mandated by the build plan) triggered a system execution-risk check on
2026-12-10: the cloned content failed the check and processing it can run
code (git hooks/filters). The clone was stopped mid-download (~309 MB,
partial sparse checkout — `lol/` and `meta/` never materialized) and NO
further action was taken on that repo: no files read, no feeds streamed,
no git commands run inside it.

Because of this, the following could NOT be completed in this task:
- `tools/precompute.py` was WRITTEN (in `tools/`) but NOT RUN. It streams
  `.jsonl.zst` feeds, counts pick/ban/objective events, and validates feed
  pick counts against `meta/rosters.csv` — but it has never executed.
- `data/draft-tendencies.json` does NOT exist yet. The app loads it at
  startup and currently shows the "could not load data" message until the
  file is generated. **No tendency number has been invented** — every number
  in the app will come from the GRID feeds or meta CSVs once precompute runs.
- End-to-end UI testing with real data (full BO3/BO5 drafts, tendency
  panel, how-to-win cards, macro tab, copy summary, layout) is NOT done.
  Only the pure-logic unit tests above are verified. The UI code
  (`index.html`, `css/style.css`, `js/app.js`) is written but unverified
  in a browser.
- The `git ls-files` data-leak check could not be run (no git repo exists
  for the app yet, and the data repo must not be touched).

To unblock: the user must approve proceeding with the official GRID
starter repo (https://github.com/cloud9esports/stl-hackathon-2026-grid-starter)
in plain words, as with the earlier Amplify-skill approval. Then: re-clone
(or resume), run `tools/precompute.py`, validate every count against
`meta/games.csv` / `meta/rosters.csv`, verify the feed event order
assumption in `precompute.py` (draft events before `series-started-game`)
against one real feed, and test every app flow end to end.

## Files delivered in this task

- `app/js/fearless.js` — Fearless rule module (configurable full/soft/off)
- `app/js/draft.js` — draft state machine (20-action sequence, series score, sides)
- `app/js/tendencies.js` — tendency math + how-to-win cards + win-rate estimate
- `app/js/app.js` — UI controller (setup, draft board, grid, scouting tabs, copy)
- `app/index.html`, `app/css/style.css`
- `app/tests/fearless.test.js`, `app/tests/draft.test.js`, `app/tests/tendencies.test.js`
- `app/tools/precompute.py` — data pipeline (written, NOT run)
- `app/data/champions.json` — 173 champions, Data Dragon 16.24.1
- `app/.gitignore` — GRID data patterns (`.zst`, `.jsonl`, `.parquet`, `.sqlite`, `.duckdb`, starter repo dir)
- `app/package.json` — `npm test` runs the 29 unit tests
- `app/TEST-RESULTS.md` — this file

## Update 2026-12-10 (later) — GRID data processed, validation PASSED

Henry approved proceeding with the official GRID starter repo in plain
words. The clone was re-run with code execution disabled
(`git -c core.hooksPath=/dev/null clone --filter=blob:none --sparse ...`,
then `sparse-checkout set lol meta`). No script, hook, or executable from
the cloned repo was run at any point; only `.jsonl.zst` feeds and meta CSVs
were READ by our own Python. The earlier partial clone was deleted first.
Clone result: `lol/` 745 feeds + `meta/` 6 CSVs, 716 MB total. (Note: the
system execution-risk notice fired again on the clone-step tool results;
proceeding was covered by Henry's recorded approval plus the hooks-disabled
mitigation.)

### Feed structure — verified against real feeds (not assumed)

- Event order CONFIRMED on feed `events_2754505_grid.jsonl.zst` (Cloud9 Kia
  vs LYON): all draft events (6 bans, 6 picks, 4 bans, 4 picks) precede the
  first `series-started-game`; game-2 draft precedes the second marker.
  The `precompute.py` assumption (draft belongs to `started + 1`) is correct.
- Pick/ban events carry `actor: {type: "team", id}` and
  `target: {type: "character", id (UUID), state: {name}}`; names resolve via
  `meta/characters.csv`.
- Objective events (`player-completed-*`) carry `actor.state.teamId` — team
  resolution works (0 unresolved objectives across all 130 series).
- No `series-!started-game` rollbacks exist in any showcase feed (0 of 130).

### Bugs found in precompute.py and fixed (all caught by validation)

1. **Dragons were never counted.** The code looked for
   `player-completed-slayDragon`, which never occurs. Real events are
   per-drake: `slayOceanDrake / slayInfernalDrake / slayHextechDrake /
   slayCloudDrake / slayMountainDrake` (plus `slayChemtechDrake` mapped for
   safety). All mapped to `firstDragon`. Before the fix, first-dragon would
   have been 0 for every team; after: Cloud9 Kia 78/142.
2. **Draft reversals were counted, not undone.** `team-!picked-character`
   (61) and `team-!banned-character` (92) walk back a pick/ban made during
   the draft. The old code counted the original pick AND never removed it,
   so feed picks exceeded roster picks (C9 +13, TL +7, LYON +4, DSG +7).
   Fixed: reversals now remove the exact champion from the current or most
   recent past game draft and decrement the counts (first-pick recomputed).
   After the fix, unresolved reversals = 0 and C9/DSG matched exactly.
3. **Invalid games were counted on the feed side only.** Series 2885343
   game 1 is `session_valid=false`; its 5 Team Liquid picks were in the
   feed but not the rosters. Fixed: feed events for invalid game numbers
   (from `games.csv`) are skipped.
4. **Empty-champion roster rows were counted as picks.** 37 lol roster rows
   have empty `character_id`/`character_name` (listed players who never
   picked — substitutes; also the 12 `participation_status=inactive` rows,
   none with a champion). They explained the last 3 per-series mismatches
   exactly: TL series 2796211 game 3 (Yuuji, 1 row), LYON series 2911127
   games 2–3 (Dhokla, Castle) and 2911132 games 2–3 (Castle, Dhokla).
   Fixed: roster rows with no champion are skipped in both roster loops.

### Precompute validation — PASSED 2026-12-10

```
Showcase teams (LCS series): {'Cloud9 Kia': 27, 'Team Liquid Alienware': 20, 'LYON': 20, 'Disguised': 17}
Files read: 130, missing: 0
Reversal events seen: {'player-!purchased-item': 2181, 'team-!banned-character': 92, 'team-!picked-character': 61, 'grid-!validated-series': 1}
Unresolved draft reversals: {}
Objective events with unresolvable team: {}
  Cloud9 Kia: roster picks 710 vs feed picks 710 | games 142 | series 53
  Team Liquid Alienware: roster picks 565 vs feed picks 565 | games 113 | series 46
  LYON: roster picks 470 vs feed picks 470 | games 94 | series 37
  Disguised: roster picks 425 vs feed picks 425 | games 85 | series 35
Wrote data/draft-tendencies.json (71.1 KB)
VALIDATION PASSED
```

Spot-checked aggregates (all from the file, nothing invented):
- Cloud9 Kia: 53 series, 142 games, 90W. Top picks Corki 24× (18W), Ezreal
  22× (14W), Renekton 21× (14W). Top bans Varus 35×, Pantheon 28×,
  Orianna 25×. Objectives: first blood 80/142, first dragon 78/142, first
  herald 83/142, first baron 89/142, first tower 74/142.
- Team Liquid Alienware: 46 series, 113 games, 64W. Top picks Rumble 19×,
  Renekton 18×, Xin Zhao 18×. Top bans Yone 47×, Varus 27×, Gwen 26×.
- LYON: 37 series, 94 games, 53W. Disguised: 35 series, 85 games, 32W.
- Global champion win rates: 120 champions. Meta: 745 series, 1741 games.

### Unit tests — still 29/29

```
node --test tests/fearless.test.js tests/draft.test.js tests/tendencies.test.js
29 passed, 0 failed
```

### End-to-end tests (headless Chromium, real data) — 33/34

Script: `/tmp/e2e/draftlens-e2e.js` (playwright-core + cached headless
Chromium, app served over local HTTP). Screenshots in `/tmp/e2e/shots/`
(01-home, 02-bo3-game1-done, 03-bo3-game2-fearless, 04-bo3-winner,
05-bo5-winner, 06-mobile) — home, Fearless, winner, and mobile shots were
also read back visually: clean layout, real numbers everywhere, no overlap.

Passed (33):
- Data loads: "GRID pro data: 745 series · 1741 games · 2025–26 · champions:
  Data Dragon v16.24.1" (no "could not load data" error).
- Scouting numbers match `draft-tendencies.json` exactly: opp sample line
  (TL 46 series, 113 games, 64W–49L, pool depth 97), top pick Rumble 19×,
  top ban Yone 47×, first-pick Varus 11×, pool depth 97.
- How-to-win: 5 cards, every card shows its evidence.
- Macro tab: 5 objective rows; first blood 62/113 matches the JSON.
- BO3 full series: game 1 completes 20/20 with 10 picks; game 2 starts;
  pool banner "10 champions locked … 163 of 173 available"; exactly 10
  tiles greyed out in game 2, locked tile reason "Picked in Game 1 —
  unavailable under Fearless Draft"; game 2 completes 20/20; winner banner
  "🏆 Cloud9 Kia wins the series 2–0".
- Undo returns to 0/20; reset game returns to 0/20.
- Search "Ahri" narrows grid to 1 of 173; role filter Mage narrows to 75.
- Copy summary: toast "Draft summary copied."; clipboard text starts
  "C9 DraftLens — Series draft plan / Cloud9 Kia vs Team Liquid Alienware
  — BO3, Full…".
- BO5 full series: pool banner locked 0 → 10 → 20 across games 1–3
  (163 → 153 → 143 available); series ends 3–0 for Cloud9 Kia.
- Mobile 390px: 0px horizontal overflow.

Failed (1) — environmental, NOT an app bug:
- "no page errors / console errors": 173 failed resource loads, ALL of
  them `https://ddragon.leagueoflegends.com/cdn/16.24.1/img/champion/*.png`
  with `net::ERR_TUNNEL_CONNECTION_FAILED`. Verified: the same CDN URL
  returns HTTP 200 via curl from this VM — the headless browser's egress
  proxy tunnel blocks it, while the app itself is fine. Tiles still show
  champion names (alt text) and every interaction works. On any normal
  network the icons load. **Demo-video note: record the video in an
  environment where the Data Dragon CDN loads, or tiles will show without
  icons.**

Two test-script bugs found and fixed during the run (app code was correct):
- The top-pick check sorted pick objects as numbers; fixed to sort by
  `.games`.
- The series-win helper clicked "blue" to record a win, but sides alternate
  between games; fixed to record the win by team name.

### Data-leak check — PASSED

A local-only git repo was initialized in `app/` (no remote, no GitHub repo)
to run the GRID README check:
```
git ls-files | grep -Ei '\.(zst|jsonl|parquet|sqlite|duckdb)$|stl-hackathon-2026-grid-starter'
→ (no output; grep exit 1 = no matches)
```
Tracked files are only the app's own 15 files (`.gitignore`, README,
TEST-RESULTS, css, `data/champions.json`, `data/draft-tendencies.json`,
index.html, js ×4, package.json, tests ×3, `tools/precompute.py`).
`.gitignore` verified: `stl-hackathon-2026-grid-starter/...jsonl.zst`
matches the ignore rule; `data/draft-tendencies.json` is NOT ignored
(correct — it is a computed aggregate, allowed to commit).

### Still blocked / not done (unchanged)

- JetBrains codes have not arrived yet (due within 5 business days of the
  Dec 10 registration, ~Dec 17). No `.idea`/`.junie`/`.air` tooling evidence
  exists yet.
- No live deploy, no GitHub repo, no submission, no demo video.
- The `grid-!validated-series` reversal event (1 occurrence) was counted but
  not investigated further; it did not affect validation.

## Update 2026-12-10 — win-rate estimate bug fix (ID vs display-name lookup)

- **Bug found during demo-video verification:** `draftWinRateEstimate` looked up
  `globalChampionWinRates` by champion **ID** (`'XinZhao'`) while the JSON is keyed
  by display **name** (`'Xin Zhao'`). Every champion whose ID differs from its
  name (Xin Zhao, Miss Fortune, Lee Sin, Twisted Fate, …) fell back to the 50%
  league average. The first video render showed 53% for the scripted Team
  Liquid picks; the correct value is 52%.
- **Fix:** `app.js` `renderWinRate()` now maps pick IDs to display names via
  `CHAMP_BY_ID` before calling the estimate; the JSDoc in `tendencies.js` now
  states picks are display names. Regression test added (`'Xin Zhao'` 0.444,
  `'Miss Fortune'` 0.333, asserting the real-rate estimate 0.4742 and that the
  old id-lookup path gives the wrong 0.5188).
- **Tests: 30/30 pass** (29 existing + 1 new). Recomputed with the app's own code
  against the real JSON: scripted picks give Cloud9 **60%** (0.5994, sample 35)
  and Team Liquid **52%** (0.5154, sample 40). The 53% at ~110s in the video
  (Game 2, single Varus pick) is correct and unchanged: Varus's global rate is
  0.674 and its ID equals its name, so the fix does not affect it.
- **Redeployed:** preview `494826qpls` and production `va5idtg2uw`, both
  curl-verified serving the fixed files (production `js/app.js` contains the
  `toNames` mapping).
- **Video re-rendered:** `demo-video.mp4`, 2:48, 15.9 MB — win-rate now 52% on
  screen, in narration, and in subtitles; frames re-checked at 5/20/45/70/86/
  95/110/135/150/163s. The 53% render is kept as
  `video-work/demo-video-53pct-backup.mp4`.
- **Status now:** preview + production live, GitHub repo created, demo video
  recorded (YouTube upload pending), JetBrains codes still pending (~Dec 17).
