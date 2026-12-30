# C9 DraftLens — AI-Powered Workflow Story

**Bonus prize entry:** Best AI-Powered Workflow Story ($1,000), Cloud9 x
JetBrains: Sky's The Limit Hackathon 2026.
**Status:** Everything described here actually ran and is verified against
the project's test records. Nothing in this file claims tool usage that
has not happened.

## 1. The workflow: agentic coding with a test-everything rule

DraftLens was built by an agentic AI coding workflow, not by typing code
line by line. The workflow had one non-negotiable rule, set before the first
file was written: **test every page and every function by actually running
it, and never trust a claim that has no observed evidence behind it.** Every
build step ended with a test run, and every test run ended with a written
record of what passed, what failed, and what the evidence was
([TEST-RESULTS.md](TEST-RESULTS.md)).

Concretely, the build was split into small, verifiable tasks, each handed to
an agent with its own brief, its own success criteria, and a hard limit
("do not invent numbers; do not create accounts; do not deploy"). The agent
returned code plus test evidence; a human-level review step checked the
evidence against the source files before the next task started. The result
is a project where every number on screen can be traced back to a real GRID
feed event or a meta CSV row.

## 2. What the workflow actually caught

The value of the workflow is best shown by what it caught — four pipeline
bugs and four logic bugs that would have shipped as wrong numbers on screen:

**Data pipeline (`tools/precompute.py`) — caught by a validation gate, not
by inspection.** The pipeline was required to prove itself: feed pick counts
per team had to match roster pick counts exactly, or the script exited
non-zero. That gate caught four real bugs:

1. **Dragons were never counted.** The code looked for
   `player-completed-slayDragon`, an event that never occurs. Real events
   are per-drake (`slayOceanDrake`, `slayInfernalDrake`, …). Before the
   fix, first-dragon would have been 0 for every team; after: Cloud9 Kia
   78/142.
2. **Draft reversals were counted, not undone.** 61 `team-!picked-character`
   and 92 `team-!banned-character` events walk back a pick/ban made during
   the draft. The old code counted the original pick and never removed it,
   inflating feed picks (Cloud9 Kia +13, Team Liquid +7). Reversals now
   remove the exact champion.
3. **An invalid game leaked in.** Series 2885343 game 1 is
   `session_valid=false`; its 5 Team Liquid picks were in the feed but not
   the rosters. Invalid games are now skipped.
4. **Empty roster rows counted as picks.** 37 roster rows have no champion
   (substitutes who never picked). They explained the last 3 per-series
   mismatches exactly.

After the fixes: roster picks = feed picks **exactly** for all four showcase
teams (Cloud9 Kia 710 = 710, Team Liquid 565 = 565, LYON 470 = 470,
Disguised 425 = 425), 0 unresolved reversals, 0 unresolvable objectives.

**App logic — caught by unit tests.** 30 unit tests (Fearless rules, draft
state machine, tendency math) caught three real bugs plus one more:

1. **Series wins counted by side, not team name.** After the side swap
   between games, a team winning as red was not credited.
2. **Soft Fearless locked by side, not team.** The lock followed the side,
   so after a swap the wrong team was locked.
3. **The win-rate estimate dropped unpicked slots.** The mean divided by 5
   but only summed picked slots.
4. **Within-game pick uniqueness.** A champion picked by blue could be
   picked by red in the same game.

**End-to-end — 33/34 in headless Chromium with real data.** Full BO3 and
BO5 series, Fearless enforcement on every game transition, filters/search,
undo/reset, copy summary, mobile layout. The single failure was
environmental (champion icons blocked by the test browser's egress proxy,
while the same URLs return HTTP 200 via curl) — the app itself was fine.

## 3. Verification as a first-class step

Two verification habits ran through the whole build:

- **Rules were verified against four independent sources, not one.**
  Fearless Draft semantics (Full/Hard is the standard; picks locked for both
  teams; bans fresh each game) were checked against worldgamecommunity.com,
  blog.loltheory.gg, clip.dor.gg, and gpadtester.net before a line of draft
  logic was written — and the rule module was kept configurable so a
  correction is a one-line change.
- **"Probable" and "confirmed" were kept apart.** A claim counted as
  confirmed only when directly observed (a passing test, a screenshot, a
  matching count). Everything else stayed marked as unverified until the
  evidence existed. The one e2e failure above is reported as an
  environmental failure with its cause, not hidden and not blamed on the
  app.

## 4. The JetBrains part of the workflow

WebStorm 2026.3.1 opened and indexed this project, and its own inspection
engine (`bin/inspect.sh`, Default profile) ran over the whole codebase.
It returned 42 findings. Most were false positives we could explain and
document — CSS classes applied via JS `className`, a local `$` helper that
is not jQuery, dynamic JSON property access — but one was real: an unused
`const names = Object.keys(score);` at `js/app.js:125`, which we removed.
That is the same pattern as the rest of the build: a tool flags, a human
judges which flags are real, and the test suite (30/30 after the removal)
proves the fix changed nothing else. The `.idea/` folder WebStorm
generated is committed in this repo as evidence, and
[TOOLING.md](TOOLING.md) records the session in full, including what did
not work.

## 5. What the workflow cost

$0. The GRID data is free for hackathon use, Riot Data Dragon is a free
public CDN, the app is a static site, and the AI tooling ran on free tiers. The
expensive part was never money — it was the discipline of proving every
number before it reached the screen.
