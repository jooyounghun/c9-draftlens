# C9 DraftLens — AI-Powered Workflow Story

**Bonus prize entry:** Best AI-Powered Workflow Story ($1,000), Cloud9 x
JetBrains: Sky's The Limit Hackathon 2026.
**Status:** The agentic workflow described in sections 1–3 actually ran and
is verified. The JetBrains Air + Junie portion (section 4) is **planned and
pending** the participant codes (due ~2026-12-17) — see the TODO at the
bottom. Nothing in this file claims JetBrains-tool usage that has not
happened.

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

## 4. The JetBrains part of the workflow — planned, pending codes

> **TODO (complete after the participant codes arrive, ~2026-12-17):**
> run a real work session in **WebStorm** with **JetBrains Air** + **Junie**
> on this project — delegate at least one multi-file task to the agents
> (e.g. a UI polish pass or the stretch self-scouting mode), review their
> changes in the IDE, commit the resulting `.idea/`, `.junie/`, and `.air/`
> folders, and replace this section with what each tool actually did, with
> concrete examples. Do not submit this file as a finished AI workflow
> story until this section is real.

The plan: WebStorm as the primary IDE (this is a JavaScript web app),
JetBrains Air as the agentic layer that lets coding agents work while the
developer reviews, and Junie as the coding agent for implementation and
test-writing. The participant codes (All Products Pack + AI Ultimate, two
months free) were requested at registration on 2026-12-10 and arrive by
email within 5 business days. Junie Lite is the free fallback if the codes
are late.

## 5. What the workflow cost

$0. The GRID data is free for hackathon use, Riot Data Dragon is a free
public CDN, the app is a static site, and the AI tooling is covered by the
participant codes (or the free Community editions + Junie Lite). The
expensive part was never money — it was the discipline of proving every
number before it reached the screen.
