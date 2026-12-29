# Contributing

Read this once. [docs/WORKFLOW.md](docs/WORKFLOW.md) is the process; [docs/AI-RULES.md](docs/AI-RULES.md)
binds every AI-assisted step.

## 0. The loop

```
  PICK → READ → PLAN (approved) → BUILD (tests first) → VERIFY (evidence) → PR → REVIEW → MERGE
  /pick-story  story + demo  /plan-story  /implement-story  /verify-story  /raise-pr  /review-pr  merge
```

**Merging:** only with `python tools/run.py merge <N>` (or `make merge PR=<N>`), never GitHub's
merge button. It refuses unless every check on the PR is green, then squash-merges (merge commit
for `dev → main`) and keeps the branch. GitHub cannot block merges on this free private repo
(D-004), so this command is the guard (C-007; details in WORKFLOW → *Merging*).

## 1. One story is one file

`specs/{module}/{feature}/{story}/{story}.story.md`, generated from `tools/catalogue.py`:

| § | Section | Purpose |
|:--:|---|---|
| — | Metadata | Key, tier, priority, persona, kind, branch, issue title, demo, review path |
| 1 | User story | As a / I want / So that |
| 2 | Business value | Why it matters |
| 3 | Scope | In scope, out of scope (with sibling stories), stop-and-ask rule |
| 4 | Acceptance criteria | AC-n Gherkin scenarios + V-n verification traps — the contract |
| 5 | Dependencies | Must be merged first; module prerequisites; what it unblocks |
| 6 | Design reference | Prototype screen, demo page, architecture, clarifications |
| 7 | Test plan | Every AC/V ID → test level → required test title prefix |
| 8 | Workflow | The exact branch and commands for this story |
| 9 | Verification checklist | AC, traps, standard checks by kind, process checks |
| 10 | Definition of done | — |

Each story also has a **demo page** (`mocks/stories/<KEY>-<slug>.html`): where it sits in the flow,
every scenario step by step, the traps, the prototype screen and an interactive checklist.

## 2. The app's script contract

The app lives in `web-ui/` (D-006); run these there. Use the Node version in `web-ui/.nvmrc`
(installs refuse any other: `engine-strict`), and install with `npm ci` so the lockfile's exact
versions are used. New packages are saved at exact versions (`save-exact`). Each script arrives
with the story that needs it, and CI runs a step only once what it needs exists:

| Script | Does | From |
|---|---|---|
| `npm run check` | ESLint (zero warnings) + Prettier check + `tsc --noEmit` + unit/component tests | FND-001 |
| `npm run build` | Production build, for deploying: **refuses** a missing or `demo-` Firebase project (put the real config in git-ignored `web-ui/.env.production`; go-live P3) | FND-001 |
| `npm run build:check` | The same production bundle with `--mode check`, which never refuses: what CI and the local checks run. Never deploy it | go-live P3 |
| `npm run test:scaffold` | FND-001's scaffold checks (fresh clone, broken files, strictness, pinning, hooks). Slow (~1.5 min, runs `npm ci`); not part of `check`. CI runs it from FND-002 — in full only when the setup changes (`tools/scaffold-changed.py`) and for releases (PRs into and pushes to `main`); otherwise the check runs just the repo-wide pre-commit hooks (secrets, large files, whitespace) and passes, to save CI minutes | FND-001 |
| `npm run test:rules` | Firestore security-rules tests in the emulator (`firebase emulators:exec` + `vitest.rules.config.ts`); CI runs it because `firebase.json` exists | FND-006/007 |
| `npm run emulators` / `npm run seed` | Local Auth + Firestore emulators (ports: §2b) (`demo-parlour`, no account) and sample data from the prototype (C-008); copy `web-ui/.env.example` to `.env` first; needs Java 21 | FND-006 |

`firebase-tools` is run pinned through `npm exec --engine-strict=false --package=firebase-tools@15.38.1`
rather than installed: its dependency `superstatic` does not yet declare Node 26, and our
`engine-strict` would refuse it. Only that one command relaxes the engine check. (Its own
dependencies are therefore resolved fresh on each CI run, outside the lockfile — accepted for a
dev-only tool; caching the emulator download in CI is a possible `chore/`.)

**Production Firebase config:** `vite build` in `production` mode (`npm run build`) **fails** when the
Firebase project ID is missing or starts with `demo-` (`web-ui/scripts/build-guard.mjs`, go-live P3),
so a broken config can never reach users; `firebaseSettings` still refuses one at runtime too. CI,
the scaffold test and the local checks build with `npm run build:check` (`--mode check`), which never
refuses and is never deployed.
| `npm run test:e2e` | Playwright on the emulators (seeded) at phone sizes: Android Chrome 360 px and iPhone (WebKit); `EVIDENCE_DIR=<folder>` also saves screenshots for the PR. One-time: `npx playwright install chromium webkit`. Stop any running `npm run dev` first (Vite allows one dev server per project) | ACC-001 |
| `node scripts/make-icons.mjs` | Renders the installable app's icons (`public/icons/`: 192, 512, maskable 512, Apple 180) from `scripts/icon.svg` with Playwright's Chromium. Re-run when the parlour's real logo replaces the placeholder (C-069) | CX-013 |
| `worker/`: `npm run check` / `npm run dev` | The Cloudflare Worker: format, type check, tests (token checks + local Workers runtime); local dev server. Secrets only via `wrangler secret put` or git-ignored `.dev.vars` | FND-008 |

## 2a. Local checks (pre-commit hooks)

Copied from `auropro-hyd/predictive-maint-platform` (D-006). Install once after cloning:

```powershell
python -m pip install --user pre-commit
python tools/run.py fe-install
python tools/run.py pre-commit-install
```

On commit: whitespace and file checks, gitleaks secret scan, a block on `.env` files, Prettier
and ESLint on `web-ui/`. On push: `tsc` and Vitest on `web-ui/`. Run any of them directly with
`python tools/run.py fe-lint | fe-format | fe-format-check | fe-typecheck | fe-test | fe-coverage`
(or `make fe-…`). Every fe- task skips until `web-ui/package.json` exists, and fails if
`web-ui/` exists but `fe-install` has not been run. Never bypass a hook with `--no-verify`.

## 2b. Parallel worktrees (per-worktree ports)

Every local port — Firestore and Auth emulators, the emulator hub and logging servers, Firestore's
websocket, the e2e app (5174), the speed and install previews (5175, 5176), `npm run dev` and
`npm run preview` — comes from one variable, `PARLOUR_PORT_BASE` (`web-ui/scripts/ports.mjs`):

| `PARLOUR_PORT_BASE` | Ports |
|---|---|
| unset (CI, default) | the fixed ports as before: 8080, 9099, 4400, 4500, 9150, 5174–5176; Vite's own 5173/4173 |
| a number `n` (1024–65526) | `n` Firestore, `n+1` Auth, `n+2` hub, `n+3` logging, `n+4` websocket, `n+5` e2e app, `n+6` speed, `n+7` install, `n+8` dev, `n+9` preview |
| `auto` | a block of ten from 20000–29999 picked from this worktree's path: the same each run, moved on to the next block only if a port in it is taken |

`npm run emulators`, `test:rules` and `test:e2e` go through `scripts/emulators.mjs`: with a base it
checks every port is free, writes a git-ignored `firebase.<base>.local.json` with the moved ports
(UI off) and hands the number on to the seed, Playwright and the rules tests. So two worktrees, each
with `auto`, run their emulator tests at the same time without sharing anything (at most two at
once: see §2c):

```powershell
python tools/run.py fe-rules --port-base auto
python tools/run.py fe-e2e --port-base auto
python tools/run.py ports --port-base auto
```

(or `$env:PARLOUR_PORT_BASE='auto'; npm run test:e2e` in `web-ui/`). For `npm run dev` against
`npm run emulators` on moved ports, set in both shells the **number** from the emulators' first line
(`Emulators on PARLOUR_PORT_BASE=…`): `auto` is resolved only by the emulator script, and while this
worktree's emulators run, `npm run ports` with `auto` shows the next free block, not theirs. Only the
dev server reads the moved emulator addresses; the builds and the unit tests never do.
Runs on the default ports still share 8080/9099, so only one of them can run at a time. Two worktrees
whose paths land on the same block and start in the same second can still clash; the second then
stops with "port … already in use" (or the emulator's own error) — run it again and it moves on.

## 2c. Before every push

Test, then push at once. Locally, run what proves your change; **GitHub CI runs the full suite** on
every push to a PR (Linux: unit, rules, every e2e spec on Android Chrome and iPhone WebKit, scaffold,
Worker). A PR merges only when all **5 checks are green and the PR is CLEAN** (WORKFLOW → *Merging*).

1. **Always** — no emulators needed:

   ```powershell
   cd web-ui; npm run check; npm run build:check; cd ..
   python tools/run.py generate; git diff --exit-code   # generated files up to date: no diff
   python tools/run.py lint-plan
   ```

   **If `firestore.rules` or `web-ui/tests/rules/` changed**, also the rules tests:
   `python tools/run.py fe-rules --port-base auto`.
2. **The story's own e2e specs, plus every spec you touched**, on both phones (Android and iPhone run
   by default), in one emulator run:

   ```powershell
   python tools/run.py fe-e2e --port-base auto e2e/<story>.spec.ts e2e/<touched>.spec.ts
   ```

**At most two emulator runs at once** on one machine (a 4-core laptop): rules and e2e runs from
parallel worktrees slow each other until tests time out. Take a slot before an emulator run by
creating a folder next to the repository, `.emu-slot-1` or `.emu-slot-2` (`mkdir` fails if it
exists: then wait and try again), and remove it as soon as the run ends. Each run uses
`--port-base auto` (§2b).

A failure in CI that you did not see locally is fixed on the same branch, like any other failure.

## 3. Tests

- Every test that proves a requirement has a title starting with its ID: `AC-2: …`, `V-1: …`.
- Each must be seen **failing before** the implementation.
- Rules tests use the harness (FND-007, `web-ui/tests/rules/harness.ts`) and cover signed out, guest,
  customer, another customer, owner — one line per identity:

  ```ts
  const h = await rulesHarness('bookings')                    // own demo- project, real firestore.rules
  await h.seed((db) => db.doc('bookings/b1').set({ customerId: UID.customer }))
  await h.expect((db) => db.doc('bookings/b1').get(), {
    signedOut: 'denied', guest: 'denied', otherGuest: 'denied',
    customer: 'allowed', otherCustomer: 'denied', owner: 'allowed',
  })
  ```
  A mismatch fails with every wrong identity listed (`guest: expected denied, was allowed`). The owner
  is `users/owner` with `role: 'owner'`; guests sign in anonymously (D-008); customers use Google.
  Data is reset to the seeds before each identity, so writes never leak between identities; call
  `h.reset()` between tests that share a harness.
- Coverage ≥ 80% on changed code.

## 4. Implementation review

`execution/{module}/{feature}/{story}/{story}.implementation.review.md` — created at planning,
completed at verification. It is what marks a story built: CI and the dependency checker read it.

```markdown
# Implementation review: <KEY> <title>
**Status**: In progress | Done
**Branch**: story/<KEY>-<slug>  ·  **Issue**: #N  ·  **PR**: #N

## Plan          approach, files, data & rules, tests table, states, risks, out of scope, approval
## Built         what changed, by commit
## Proved        real output of npm run check, test:rules, build
## Verified      one row per §9 item: verdict + evidence
## Deviations    "None" or clarification IDs
## Stubbed       anything faked, and the story that replaces it
```

## 5. Secrets

Never commit `.env`, service-account keys or tokens. `.env.example` lists names only. The FCM
service account lives only in Cloudflare Worker secrets.

## 6. Generated files

`specs/**` (except vision, personas, system, architecture, technology), `mocks/stories/*` and
`mocks/developer-board.html` are generated. CI fails if they are out of date. Change the plan in
`tools/catalogue.py` on a `plan/` branch and run `make generate`.
