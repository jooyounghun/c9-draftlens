# C9 DraftLens

A Fearless Draft organizer and macro scouting web app for League of Legends
coaches — built for the **Cloud9 x JetBrains "Sky's The Limit" Hackathon
2026, Category 2 (LoL: Macro Scouting & Draft Management System)**.

**Live demo (preview):** https://preview-llxg--draftlens.amplify.app
**Live demo (production):** *coming soon — production deployment pending;
the preview link above is the working demo for now.*

## What it is

Coaches preparing for a best-of series need to know three things: what the
opponent picks and bans, how their draft shifts as the series goes on, and
what to do about it — and since Fearless Draft became the standard, which
champions are already gone because they were picked in an earlier game.
DraftLens answers all four from **real pro data**: 745 series / 1,741 games
from the 2025–26 seasons (LCK, LEC, LTA North/South, LCS), processed from
the official GRID feeds for this hackathon.

- **Series setup:** pick two teams, best-of-3 or best-of-5, side-selection
  rule (alternate / loser picks / winner picks), Fearless mode (Full / Soft /
  Off).
- **Draft board:** the standard 20-action tournament draft per game (ban
  3+3, pick 3+3, ban 2+2, pick 2+2). Full Fearless enforcement: champions
  picked in earlier games are greyed out with the reason shown ("Picked in
  Game 1 — unavailable under Fearless Draft"). Undo, per-game reset, series
  reset.
- **Opponent scouting:** top picks, top bans, first-pick priority,
  champion-pool depth, Game 1 vs later-game shifts — every number from real
  GRID data with its sample size.
- **"How to win" cards:** data-backed counter-strategy suggestions, each
  showing its numeric evidence.
- **Live draft win-rate estimate:** a historical-data estimate (honestly
  labeled, never a prediction model).
- **Macro context:** first blood / dragon / herald / baron / tower rates
  from the same matches.
- **Copy draft summary:** one-click copy of the series draft plan.

## Who it is for

LoL coaches and analysts preparing for a best-of series — and anyone who
wants to see how a real pro team's draft habits look when they are measured
instead of guessed. The four showcase teams are Cloud9 Kia (142 games),
Team Liquid Alienware (113 games), LYON (94 games), and Disguised
(85 games).

## How to use it

1. Open the live demo (or run it locally — see below).
2. **Series setup:** choose your team and the opponent, BO3 or BO5, the
   side rule, and the Fearless mode. Click **Start series**.
3. **Draft board:** click a champion to ban or pick at each step of the
   20-action draft. Champions picked in earlier games are locked under
   Full Fearless. Use **Undo** or **Reset game** to correct a step.
4. **Opponent scouting (right panel):** switch between **Tendencies**,
   **How to win**, and **Macro** to see the opponent's habits, the
   counter-strategy cards, and their early-objective rates.
5. **Copy draft summary** (top right) copies the whole series plan as text.

Static single-page app (HTML/CSS/JS, no framework, no backend, no login).
State lives in memory and resets on refresh, so every visitor starts from
the same deterministic state.

## Run it locally

```bash
# from this folder
python3 -m http.server 8000
# open http://localhost:8000
```

## Data pipeline

`tools/precompute.py` streams the GRID LoL feeds (`.jsonl.zst`) from the
starter repo cloned NEXT TO this project and writes the small static
`data/draft-tendencies.json` (71.1 KB) the app ships with:

```bash
STL_DATA_DIR=../stl-hackathon-2026-grid-starter python3 tools/precompute.py
```

Picks/wins come from `meta/rosters.csv` + `meta/games.csv`; bans, first
picks and objectives from the feed events. Feed pick counts are validated
against roster pick counts per team — the script exits non-zero on any
mismatch. After validation, the counts match **exactly** for all four
showcase teams (Cloud9 Kia 710 = 710, Team Liquid 565 = 565, LYON 470 = 470,
Disguised 425 = 425).

Champion names/icons come from Riot Data Dragon CDN (v16.24.1);
`data/champions.json` (173 champions) is cached locally.

**Never commit GRID data files.** The data is proprietary, licensed only for
building this hackathon project during the hackathon. See `.gitignore` and
run the GRID README check before every push:

```bash
git ls-files | grep -Ei '\.(zst|jsonl|parquet|sqlite|duckdb)$|stl-hackathon-2026-grid-starter'
# must print nothing
```

Only computed aggregates (`data/draft-tendencies.json`) and public static
champion data (`data/champions.json`) are committed — never raw feed files.

## Tests

```bash
npm test   # node --test: 29 unit tests (Fearless rules, draft state machine, tendency math)
```

Full results, including end-to-end tests with real data (33/34 — the one
failure is environmental, a CDN block in the test browser's proxy, not an
app bug), are in [TEST-RESULTS.md](TEST-RESULTS.md).

## Methodology, tooling, AI workflow

- [METHODOLOGY.md](METHODOLOGY.md) — approach, Fearless rule semantics,
  data pipeline and validation, worked examples, honest win-rate labeling.
- [TOOLING.md](TOOLING.md) — **DRAFT**: which JetBrains tools are used and
  what each one did. The participant codes (All Products Pack + AI
  Ultimate) are due by email around 2026-12-17; the file lists exactly what
  must be completed after they arrive.
- [AI_SHOWCASE.md](AI_SHOWCASE.md) — the Best AI-Powered Workflow Story
  entry: the agentic workflow that built this project, what it caught, and
  the planned JetBrains Air + Junie session (pending the codes).

## Category

**Category 2 (LoL): Macro Scouting & Draft Management System.**

## Original work

C9 DraftLens is original work created for this hackathon (registration and
submission period: Nov 17, 2026 – Jan 12, 2027). It is solely owned by the
entrant. The GRID data is used under its hackathon-only license; champion
names and icons come from Riot's public Data Dragon CDN under Riot's
developer policies, presented in original form. License: MIT — see
[LICENSE](LICENSE).

## Hackathon

- Devpost: https://cloud9.devpost.com/
- Submission deadline: **Jan 12, 2027 11:00 AM PT (Jan 13, 2027 04:00 KST)**
- Judging: Jan 27 – Feb 3, 2027. Winners announced ~Feb 8, 2027.
