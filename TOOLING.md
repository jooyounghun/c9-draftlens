# C9 DraftLens — Tooling Explanation

> **DRAFT — TODO before submission.** The JetBrains participant codes have
> not arrived yet (see below). This file must be completed after the codes
> arrive: (1) redeem the All Products Pack + AI Ultimate codes, (2) run a
> real work session in WebStorm with JetBrains Air + Junie on this project,
> (3) commit the resulting `.idea/`, `.junie/`, and `.air/` folders as
> evidence, and (4) replace the TODO section at the bottom of this file with
> what each tool actually did in that session. **Nothing in this file claims
> IDE usage that has not happened.**

## What this project requires

The hackathon requires building with at least one JetBrains tool (a JetBrains
IDE such as IntelliJ IDEA, PyCharm, WebStorm, Rider or DataGrip, JetBrains
Air, or the AI coding agent Junie). Proof of use is the committed
`.idea` / `.junie` / `.air` folders plus this explanation.

## Status: codes pending

- Registered for the hackathon on Devpost on **2026-12-10** (solo, account
  `jymk04130`). Every registrant receives **1 All Products Pack Code and
  1 AI Ultimate Code** (two months of free access) by email **within
  5 business days of registering** — due around **2026-12-17**.
- **As of 2026-12-10, the codes have not arrived.** No JetBrains IDE work
  session on this project has taken place yet, and no `.idea/`, `.junie/`,
  or `.air/` folders exist in the repo yet.
- A free JetBrains account will be created to redeem the codes when they
  arrive. No payment method is needed anywhere in this plan.

## Intended workflow (to be executed once the codes arrive)

| Tool | Intended role |
|---|---|
| **WebStorm** (via the 2-month All Products Pack code) | Primary IDE for the project: editing `index.html`, `css/style.css`, and the `js/` modules; running the test suite (`npm test`); reviewing the data pipeline in `tools/precompute.py`. WebStorm is the right fit because this is a JavaScript web app — no Java or Python IDE is needed for the app itself. |
| **JetBrains Air** (via the AI Ultimate code) | Agentic-development layer inside WebStorm: delegate multi-file tasks (e.g. "add the macro tab from the objectives data") to coding agents while reviewing their changes. |
| **Junie** (via the AI Ultimate code; Junie Lite as the free fallback) | AI coding agent for implementation and test-writing tasks, working inside WebStorm/JetBrains Air. |

Fallback if the codes are late: IntelliJ IDEA Community / PyCharm Community
(free forever, and they count as JetBrains IDEs) plus Junie Lite (free tier,
no card). The JetBrains-tool requirement is satisfiable at $0 either way.

## What has actually been done so far (without JetBrains tools)

To be explicit about the division of labour: the project so far — the data
pipeline (`tools/precompute.py`), the app code (`index.html`, `css/`,
`js/`), the 29 unit tests, the end-to-end tests, and these write-ups — was
built and tested in this workspace with scripted agent workflows and a
test-everything discipline (see [AI_SHOWCASE.md](AI_SHOWCASE.md)). That work
is real and verified (see [TEST-RESULTS.md](TEST-RESULTS.md)), but it is
**not** JetBrains-tool usage, and it is not presented as such. The JetBrains
portion of the workflow is the planned IDE session described above, which
is pending the codes.

## TODO (complete after the codes arrive)

- [ ] Create a free JetBrains account and redeem the All Products Pack +
      AI Ultimate codes.
- [ ] Install WebStorm, open this project, and run a real work session
      (code edits + `npm test` + review) with JetBrains Air + Junie.
- [ ] Commit the resulting `.idea/`, `.junie/`, and `.air/` folders to the
      repo as evidence.
- [ ] Rewrite the "Intended workflow" section above as "What each tool
      actually did", with concrete examples from the session.
- [ ] Remove this TODO block and the DRAFT banner at the top.
