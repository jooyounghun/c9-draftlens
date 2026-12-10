# C9 DraftLens — Methodology

**Project:** C9 DraftLens — a Fearless Draft organizer and macro scouting web
app for League of Legends coaches.
**Hackathon:** Cloud9 x JetBrains: Sky's The Limit Hackathon 2026, **Category 2
(LoL): Macro Scouting & Draft Management System**.
**Status:** Built and tested 2026-12-10. Live preview:
https://preview-llxg--draftlens.amplify.app
Production: https://draftlens.amplify.app

## The problem

In professional League of Legends, draft preparation is still spreadsheet
chaos. A coach facing a best-of series must answer three questions before
every game: *what does this opponent pick and ban, how does their draft shift
as the series goes on, and what should we do about it?* Since the 2025 season
made Fearless Draft the standard in tier-1 leagues, a fourth question
appeared: *which champions are already gone, because they were picked in an
earlier game of this series?* No single tool answered all four from real pro
data. DraftLens does.

## Approach

DraftLens is a static single-page web app (HTML/CSS/JS, no framework, no
backend, no login). It ships with one small precomputed dataset
(`data/draft-tendencies.json`, 71.1 KB) and one static champion list
(`data/champions.json`, 173 champions from Riot Data Dragon v16.24.1). All
draft logic runs in the browser; state lives in memory and resets on refresh,
so every coach opening the demo starts from the same deterministic state.

The app has four parts:

1. **Series setup** — pick two teams, best-of-3 or best-of-5, side-selection
   rule (alternate / loser picks / winner picks), and the Fearless mode
   (Full / Soft / Off).
2. **Draft board** — the standard 20-action tournament draft per game
   (ban 3+3, pick 3+3, ban 2+2, pick 2+2), with a searchable, role-filtered
   champion grid, undo, per-game reset, and series reset.
3. **Opponent scouting** — top picks, top bans, first-pick priority,
   champion-pool depth, Game 1 vs later-game shifts, and five
   "How to win" counter-strategy cards, each showing its numeric evidence.
4. **Macro context** — the opponent's early-objective rates (first blood,
   first dragon, first herald, first baron, first tower) from the same
   matches, so a draft decision can be weighed against what the opponent
   actually does in the first 15 minutes.

A one-click "Copy draft summary" copies the whole series plan as text.

## Fearless Draft rules — as implemented

The rule semantics were verified 2026-12-10 against four independent 2026
sources (worldgamecommunity.com Fearless explainer, blog.loltheory.gg on
Full vs Soft Fearless, clip.dor.gg 2026 rules guide, gpadtester.net First
Stand primer). All four agree:

- **Full (Hard) Fearless is the 2025–26 standard** in all tier-1 leagues
  (LCK, LEC, LTA, LCS), First Stand, MSI, and Worlds 2025 & 2026. A
  champion **picked** in an earlier game of the series cannot be picked
  again by **either** team for the rest of the series.
- **Bans do NOT carry over.** Every game has 10 fresh bans (5 per team). A
  champion banned but never picked is available again next game.
- **Pool shrink:** 10 champions locked after Game 1, 20 after Game 2,
  30 after Game 3, 40 after Game 4 — plus 10 fresh bans per game, so 50
  champions are unavailable in a Game 5.
- Rules reset when the series ends; Fearless never applies to a best-of-1.

The app enforces this live: champions picked in earlier games are greyed out
on the board with the exact reason ("Picked in Game 1 — unavailable under
Fearless Draft"). Soft Fearless (only the picking team loses the champion,
the LPL 2024 variant) and Fearless off are supported as configurable options
in the same rule module (`js/fearless.js`), so a rule correction is a
one-line change rather than a rewrite.

## Data pipeline — real GRID pro data, nothing invented

All tendency numbers come from the official GRID starter repo for this
hackathon (`cloud9esports/stl-hackathon-2026-grid-starter`, public),
cloned with a sparse checkout of `lol/` + `meta/` only (745 series feeds,
6 meta CSVs, 716 MB). The pipeline is `tools/precompute.py`, run at build
time:

```
GRID feeds (.jsonl.zst) + meta CSVs
        → tools/precompute.py
        → data/draft-tendencies.json   (the only data file the app ships)
```

- **Picks and wins** come from `meta/rosters.csv` + `meta/games.csv`.
- **Bans, first picks, and objectives** come from the feed events
  (`team-picked-character`, `team-banned-character`, `draftActions`, and
  per-drake/objective events). The feed event order was verified against a
  real feed (Cloud9 Kia vs LYON, `events_2754505_grid.jsonl.zst`): all draft
  events precede the first `series-started-game` marker.
- **Coverage:** 745 series, 1,741 games, 2025–2026 seasons, leagues LCK,
  LEC, LTA North, LTA South, LCS. 130 series files read for the four
  showcase teams; 0 missing.
- **Validation (hard gate, not a spot check):** the script counts feed picks
  per team and compares them against roster pick counts, and exits non-zero
  on any mismatch. After four bugs found and fixed during validation (see
  below), the counts match **exactly** for all four showcase teams:

  | Team | Roster picks | Feed picks | Games | Series |
  |---|---|---|---|---|
  | Cloud9 Kia | 710 | 710 | 142 | 53 |
  | Team Liquid Alienware | 565 | 565 | 113 | 46 |
  | LYON | 470 | 470 | 94 | 37 |
  | Disguised | 425 | 425 | 85 | 35 |

  Validation also confirmed 0 unresolved draft reversals and 0 objectives
  with an unresolvable team. Invalid sessions (`session_valid=false`) are
  excluded, and roster rows with no champion (substitutes who never picked)
  are skipped.

- **Bugs the validation caught and fixed:** (1) dragons were never counted
  — the code looked for `player-completed-slayDragon`, which never occurs;
  real events are per-drake (`slayOceanDrake`, `slayInfernalDrake`, …);
  (2) draft reversals (`team-!picked-character`, 61 events;
  `team-!banned-character`, 92 events) were counted instead of undoing the
  pick/ban; (3) one invalid game (series 2885343 game 1) contributed 5
  phantom Team Liquid picks; (4) 37 empty-champion roster rows were counted
  as picks.
- **Every number in the app shows its sample size** (e.g. "based on 46
  series, 113 games"), and the "How to win" cards only fire when the data
  supports the claim. No tendency number was invented, estimated, or
  hand-tuned.

### Worked examples (all from `data/draft-tendencies.json`)

- **Cloud9 Kia** (53 series, 142 games, 90W): top picks Corki 24× (18W),
  Ezreal 22× (14W), Renekton 21× (14W). Top bans Varus 35×, Pantheon 28×,
  Orianna 25×. Objectives: first blood 80/142, first dragon 78/142, first
  herald 83/142, first baron 89/142, first tower 74/142. First-pick
  priority: Varus 10×, Ezreal 9×, Vi 8×.
- **Team Liquid Alienware** (46 series, 113 games, 64W–49L): top picks
  Rumble 19× (11W), Renekton 18× (11W), Xin Zhao 18× (8W). Top bans Yone
  47×, Varus 27×, Gwen 26×. Objectives: first blood 62/113, first dragon
  56/113, first herald 75/113, first baron 67/113, first tower 76/113.
  Champion-pool depth: 97 distinct champions picked.
- **LYON** (37 series, 94 games, 53W): top picks Rumble 16× (11W), Xin
  Zhao 15× (7W), Varus 13× (8W). Top bans Poppy 20×, Vi 20×, Pantheon 20×.
  Objectives: first blood 57/94, first dragon 45/94, first herald 36/94,
  first baron 44/94, first tower 45/94.
- **Disguised** (35 series, 85 games, 32W): top picks Rumble 14× (7W),
  Jayce 12× (5W), Azir 11× (2W). Top bans Varus 23×, Jarvan IV 18×,
  Vi 17×. Objectives: first blood 37/85, first dragon 45/85, first herald
  31/85, first baron 32/85, first tower 41/85.

## The live win-rate display — honestly labeled

As picks and bans are entered, the board shows a win-rate estimate for the
current draft. This is **a historical-data estimate, not a prediction model
and not machine learning**:

- It averages the historical win rates of the picked champions in the
  dataset (120 champions have a global win rate in the file), counts 50%
  for each unpicked slot, and caps tiny-sample champions at the league
  average so a 1–0 champion cannot swing the number.
- The UI labels it as a historical estimate and the estimate returns null
  when no picks exist, rather than showing a meaningless number.
- No claim is made that the estimate predicts the outcome of a real game.

## How this solves the Category 2 problem

The category asks for draft-tendency analysis, draft organization, or
another clearly useful draft capability — answering "what pick/ban
tendencies repeat for this opponent?" and "how does the opponent's draft
shift in a Fearless Draft Game 3/4/5?" DraftLens answers both directly:
the tendency panel quantifies the opponent's habits with sample sizes, the
Game 1 vs later-game breakdown (`picksByGame`) shows the Fearless shift,
the draft board enforces the shrinking pool while you plan, and the
"How to win" cards turn the numbers into a decision ("ban this early" /
"take this away" / "play for this objective"). A coach can walk into a
series with the opponent's real habits in front of them instead of a
spreadsheet.

## Testing

- **30 unit tests, 0 failures** (`npm test`): Fearless rule module, draft
  state machine, tendency math. Three real logic bugs were caught and fixed
  by these tests (series wins counted by side instead of team name, Soft
  Fearless locking by side instead of team, win-rate estimate dropping
  unpicked slots).
- **End-to-end tests, 33/34** (headless Chromium, real data): full BO3 and
  BO5 series, Fearless enforcement on every game transition (10 locked
  tiles in Game 2 with the exact reason string), filters/search, undo/reset,
  copy summary, mobile layout at 390px with 0px horizontal overflow. The
  single failure is environmental, not an app bug: champion icons from the
  Riot Data Dragon CDN fail to load in the test browser's egress proxy
  (the same URLs return HTTP 200 via curl); tiles still show champion
  names and every interaction works.
- Full evidence: [TEST-RESULTS.md](TEST-RESULTS.md).

## Data license and limits

GRID data is proprietary, licensed only for building this hackathon project
during the hackathon. The app ships only computed aggregates
(`data/draft-tendencies.json`) and public static champion data
(`data/champions.json`); raw feed files are never committed — see the
`.gitignore` and the leak check in the README. Champion names and icons come
from Riot's public Data Dragon CDN (v16.24.1) under Riot's developer
policies; the app uses original presentation, not recreated Riot content.
Coverage is limited to the four showcase teams with the deepest GRID
coverage in the 2025–26 seasons; expanding to more teams is a matter of
re-running `tools/precompute.py`, not a code change.
