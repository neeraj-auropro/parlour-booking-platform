# Parlour Booking Platform

A premium, installable booking app for a women's beauty parlour: customers browse services and
request appointments; the owner confirms, declines or suggests a new time, and runs her day from
her phone. Runs entirely on free tiers.

See [`specs/`](specs/) for the [vision](specs/vision.md), [personas](specs/personas.md),
[system design](specs/system.md), [architecture](specs/architecture.md) and [technology](specs/technology.md).

> **Status**: planning complete — 8 modules, 28 features, 69 stories with demo pages. No application code yet.
> First READY story: **FND-001 Scaffold the application**.

## How work flows

```
GitHub issue [KEY] → story/<KEY>-<slug> branch → plan (approved) → tests first → verify → PR → review → squash into dev
```

| Read this | For |
|---|---|
| [docs/WORKFLOW.md](docs/WORKFLOW.md) | Branches, the 8-step lifecycle, releases, one-time GitHub setup |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Story layout, test naming, implementation review, script contract |
| [docs/AI-RULES.md](docs/AI-RULES.md) | Evidence, no invention, no deviation — binding on every AI step |
| [specs/STORY-INDEX.md](specs/STORY-INDEX.md) | All stories with keys, dependencies and branch names |
| [mocks/developer-board.html](mocks/developer-board.html) | Every story in build order, filter to READY, open its demo page |

Claude Code commands: `/pick-story` · `/plan-story` · `/implement-story` · `/verify-story` · `/raise-pr` · `/review-pr`

## Commands

```bash
make check-deps TIER=S0        # what is ready in a tier
make check-deps STORY=FND-001  # one story
make generate                  # re-render specs, demo pages and board from tools/catalogue.py
make lint-plan                 # validate dependencies, tiers, cycles and Gherkin
make issues                    # create/update GitHub labels, milestones and one issue per story (needs gh)
```

On Windows without `make`, use the same tasks through Python:

```powershell
python tools/run.py check-deps --story FND-001
python tools/run.py generate
python tools/run.py lint-plan
python tools/run.py issues
python tools/run.py test-tools          # unit tests for tools/
python tools/run.py merge 70            # the only way to merge: refuses unless every check is green
```

The app (needs the Node version in `web-ui/.nvmrc`; see CONTRIBUTING §2):

```powershell
cd web-ui
npm ci                  # exact versions from package-lock.json
npm run dev             # local dev server
npm run check           # lint + format check + type check + unit tests
npm run build:check     # production bundle for checking (never deployed)
npm run build           # deployable build: needs the real project in .env.production
npm run test:scaffold   # slower scaffold checks (FND-001)
```

Local Firebase (no account needed; needs Java 21 for the Firestore emulator):

```powershell
cd web-ui
Copy-Item .env.example .env    # demo config: emulators only
npm run emulators              # terminal 1: Auth + Firestore emulators
npm run seed                   # terminal 2: sample services, hours, owner account
npm run dev                    # terminal 2: the app, talking to the emulators
npm run test:rules             # security-rules tests (starts and stops the emulators itself)
npx playwright install chromium webkit   # once
npm run test:e2e               # browser tests at phone sizes on the emulators (stop `npm run dev` first)
```

The Cloudflare Worker (push and scheduled jobs; local only until a Cloudflare account exists, C-010):

```powershell
cd worker
npm ci
npm run dev      # local Workers runtime on http://127.0.0.1:8787 (/health)
npm run check    # format, type check, tests
```

Frontend checks and git hooks (the app lives in `web-ui/`; see CONTRIBUTING §2a):

```powershell
python tools/run.py fe-install           # npm ci in web-ui/
python tools/run.py pre-commit-install   # commit + push hooks (needs: pip install pre-commit)
python tools/run.py fe-lint              # also fe-format, fe-format-check, fe-typecheck, fe-test, fe-coverage
```

## Layout

```
web-ui/     the app (React + TypeScript + Vite) — scaffolded by FND-001
specs/       vision, personas, system, architecture, technology; one folder per module → feature → story
execution/   implementation reviews — the record that marks a story built
mocks/       personas prototype (source of truth for screens), developer board, stories/ demo pages
docs/        workflow and AI rules
.github/     CI, PR policy, issue status sync, PR and issue templates
knowledge/   clarifications and decisions
memory/      short notes Claude should always know about this project
templates/   story template
tools/       catalogue, generators, dependency checker
.claude/     Claude Code commands
```
