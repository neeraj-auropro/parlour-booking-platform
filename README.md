# Parlour Booking Platform

A premium, installable booking app for a women's beauty parlour: customers browse services and
request appointments; the owner confirms, declines or suggests a new time, and runs her day from
her phone. Runs entirely on free tiers.

See [`specs/`](specs/) for the [vision](specs/vision.md), [personas](specs/personas.md),
[system design](specs/system.md), [architecture](specs/architecture.md) and [technology](specs/technology.md).

> **Status**: planning complete — 7 modules, 25 features, 64 stories with demo pages. No application code yet.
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
