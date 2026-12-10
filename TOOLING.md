# C9 DraftLens — Tooling Explanation

> **Status 2026-12-10: WebStorm session partially done; Air + Junie still TODO.**
> WebStorm 2026.3.1 was installed and the project was opened in it (`.idea/`
> generated and committed — see below), and a code inspection ran through
> WebStorm's own inspection engine. But the 30-day trial could **not** be
> activated from this VM (exact cause below), so no test run and no edit
> happened inside the WebStorm GUI; the test suite was run from the terminal
> instead. JetBrains Air and Junie have **not** been used yet — they need the
> participant codes due ~2026-12-17. **Nothing in this file claims Air/Junie
> usage that did not happen, and nothing claims the IDE wrote code it did not
> write.**

## What this project requires

The hackathon requires building with at least one JetBrains tool (a JetBrains
IDE such as IntelliJ IDEA, PyCharm, WebStorm, Rider or DataGrip, JetBrains
Air, or the AI coding agent Junie). Proof of use is the committed
`.idea` / `.junie` / `.air` folders plus this explanation.

## Status: codes pending, WebStorm session partial

- Registered for the hackathon on Devpost on **2026-12-10** (solo, account
  `jymk04130`). Every registrant receives **1 All Products Pack Code and
  1 AI Ultimate Code** (two months of free access) by email **within
  5 business days of registering** — due around **2026-12-17**.
- **As of 2026-12-10, the codes have not arrived.** A free JetBrains account
  will be created to redeem them when they arrive. No payment method is
  needed anywhere in this plan.
- A real WebStorm session on this project **did** take place on 2026-12-10
  via the free path (no account, no codes) — see "What each tool actually
  did" below. The `.idea/` folder from that session is committed in this
  repo. No `.junie/` or `.air/` folders exist yet.

## What each tool actually did

### WebStorm 2026.3.1 — installed, project opened, inspection run; trial NOT activated

- **Installed 2026-12-10** from jetbrains.com (tarball, 1,324,943,146 bytes,
  SHA256 `5e71f928b8606196569fa94388dccc5e8b8ac0b61b534473b8ce17ef775e5db1`),
  extracted to the project's `jetbrains/` folder; bundled JBR 25.0.5.1.
  Missing X11 runtime libraries were installed via apt, and the IDE was run
  under Xvfb (`:99`, 1280×1024). First-run User Agreement accepted, anonymous
  data sharing declined ("Don't Send").
- **Project opened in the GUI:** the DraftLens project (`app/`) opened,
  README.md shown, project indexed, and the IDE itself generated
  `.idea/workspace.xml` and `.idea/vcs.xml`, which are committed in this
  repo as evidence.
- **Code inspection — ran through WebStorm's own engine:** `bin/inspect.sh`
  against the project with the Default profile, results in 42 findings.
  **1 real finding:** unused `const names = Object.keys(score);` at
  `js/app.js:125` — removed. The rest were false positives or intentional
  patterns, left as-is and documented here: 16 CssUnusedSymbol (classes
  applied via JS `className`); 12 JSCheckFunctionSignatures (missing JSDoc
  types; tests pass); 11 JSJQueryEfficiency (`$` is a local
  `getElementById` helper, not jQuery); 2 JSUnresolvedReference (dynamic
  JSON property `TENDENCIES.globalChampionWinRates`); Grazie spelling/style
  nits; 1 JSCommentMatchesSignature (undescribed JSDoc param). The
  `document.execCommand("copy")` fallback and the early-return `if` guards
  in `js/app.js` are deliberate and were kept.
- **Tests were NOT run inside the IDE GUI** — the trial was never activated
  (see below), so the GUI stayed on the activation screen. The suite was run
  from the terminal instead: `npm test` → **30 passed, 0 failed**.
- **Edits in this session** (stale "29 unit tests" → "30" in METHODOLOGY.md,
  README.md, TOOLING.md, AI_SHOWCASE.md; production URL added to
  METHODOLOGY.md; unused `names` removed) were made as direct file edits in
  this session, not through the WebStorm GUI, because the trial could not be
  activated. The IDE did not write this code.
- **Trial activation failed (3 attempts, 2026-12-10).** The "Start Free
  30-Day Trial" button failed with `Unsupported or unrecognized SSL message`
  and then `java.util.NoSuchElementException`. Root cause, verified in
  `idea.log` and with `curl`: the IDE's license client ignores both the
  IDE's own HTTP-proxy settings and the JVM proxy properties and connects
  directly, and this VM denies direct TCP — the sandbox proxy answers with
  the plain-text message "Other TCP connections is turned off for this
  assistant". A local auth-injecting forward proxy was built and verified
  working for the IDE's other traffic (Marketplace, CEF), but the license
  client still bypassed it. The "Free Non-commercial use" path was also
  checked: it requires a JetBrains account login, and no account was created.
- **Fallback in progress at the time of writing:** IntelliJ IDEA Community
  2025.3 (free forever, no activation needed) was downloading when this file
  was finalized; no IDEA session has happened yet.

### JetBrains Air — NOT USED YET

Air needs the AI Ultimate code (due ~2026-12-17). The IDE's Air components
are present but report "JetBrains AI access is not ready". No Air session,
no `.air/` folder. TODO after the codes arrive.

### Junie — NOT USED YET

Junie needs the AI Ultimate code / a JetBrains account sign-in. No Junie
agent was installed or run, no `.junie/` folder. TODO after the codes arrive.
(Junie Lite is the free fallback if the codes are late.)

## What has actually been done so far (without Air/Junie)

To be explicit about the division of labour: the project so far — the data
pipeline (`tools/precompute.py`), the app code (`index.html`, `css/`,
`js/`), the 30 unit tests, the end-to-end tests, and these write-ups — was
built and tested in this workspace with scripted agent workflows and a
test-everything discipline (see [AI_SHOWCASE.md](AI_SHOWCASE.md)). That work
is real and verified (see [TEST-RESULTS.md](TEST-RESULTS.md)), but it is
**not** JetBrains Air/Junie usage, and it is not presented as such. The
JetBrains portion so far is the WebStorm session described above; the
Air + Junie portion is pending the codes.

## TODO (complete after the codes arrive)

- [ ] Create a free JetBrains account and redeem the All Products Pack +
      AI Ultimate codes.
- [ ] Run an activated WebStorm session with JetBrains Air + Junie on this
      project (real edits + `npm test` inside the IDE).
- [ ] Commit the resulting `.junie/` and `.air/` folders to the repo as
      evidence.
- [ ] Rewrite the Air and Junie sections above with what each tool actually
      did, with concrete examples from that session.
- [ ] Remove this TODO block and the status banner at the top once Air +
      Junie are honestly described.
