# Workflow

How every piece of work moves from an issue to `main`. No step is optional.

## Branches

```
main ────────────●──────────────────────●───────────  production; only release and hotfix PRs
                 ▲ release PR (tier)    ▲
develop ──●──●───┴──●──●──●──────●──●───┴──────────  integration; default branch; story PRs land here
           \  ▲      \    ▲
            story/FND-001-repo-scaffold   story/FND-003-design-tokens   …  one branch per story
```

| Branch | Cut from | Merges into | Purpose |
|---|---|---|---|
| `story/<KEY>-<slug>` | latest `develop` | `develop` | One story. Name is fixed in the story file. |
| `plan/<topic>` | `develop` | `develop` | Changes to `tools/catalogue.py` and the generated plan |
| `fix/<topic>` | `develop` | `develop` | A bug against a merged story (link the `[BUG]` issue) |
| `chore/…`, `docs/…` | `develop` | `develop` | Tooling and documentation |
| `develop` | — | `main` | Release at the end of each tier, tagged `tier-S0`, `tier-S1`, … |
| `hotfix/<topic>` | `main` | `main`, then `develop` | Urgent production fix only |

**One story = one branch = one PR = one squash commit.** Because stories carry explicit
dependencies and a branch may only start when its dependencies are merged, two story branches
never need each other's unmerged code.

## The lifecycle of a story

| # | Step | Command (Claude Code) | Output | Gate |
|---|---|---|---|---|
| 1 | **Pick** | `/pick-story <KEY>` | Issue assigned, `status:in-progress`, branch created | Story is `READY` (`make check-deps STORY=<KEY>`) |
| 2 | **Read** | — | Story file, demo page and prototype screen read; questions listed | Every question answered or raised as `[CLAR]` |
| 3 | **Plan** | `/plan-story <KEY>` | Plan section of the implementation review | **You approve the plan** before any code |
| 4 | **Build** | `/implement-story <KEY>` | Tests first (seen failing), then code | Scope = §3 of the story, nothing more |
| 5 | **Verify** | `/verify-story <KEY>` | Every §9 item with evidence; review `Status: Done` | No item without evidence |
| 6 | **PR** | `/raise-pr <KEY>` | PR into `develop` using the template, `Closes #N` | CI green: plan integrity, PR policy, app checks |
| 7 | **Review** | `/review-pr <N>` | Findings as PR comments; fixes pushed to the same branch | Reviewer boxes ticked |
| 8 | **Merge** | GitHub: *Squash and merge* | Issue closes; branch deleted; later issues flip to `status:ready` | Branch protection satisfied |

## Changing the plan

Never edit generated files (`specs/**/*.md`, `mocks/stories/*`, `mocks/developer-board.html`).
Edit `tools/catalogue.py` on a `plan/…` branch, run `make generate && make lint-plan`, open a PR,
then `make issues` after it merges. If a story in progress is affected, record it as a clarification.

## When something is unclear

Stop. Open a `[CLAR]` issue quoting the exact line, add it to `knowledge/clarification-index.md`,
and continue only after it is answered. Guessing is a defect.

## Releases

At the end of each tier: open a PR `develop → main` titled `Release tier-S<n>`, run a full manual
pass on a real Android phone and an iPhone, merge, then tag `tier-S<n>` on `main`.

## One-time GitHub setup

1. Create branch `develop` from `main`, then **Settings → General → Default branch → `develop`**.
   (Issues close automatically via `Closes #N` only when the PR merges into the default branch.)
2. **Settings → General → Pull Requests**: allow *Squash merging* only; enable *Automatically delete head branches*.
3. **Settings → Branches → Add rule** for `develop` and for `main`:
   - Require a pull request before merging
   - Require status checks to pass: `Plan integrity`, `PR policy`, `App checks`
   - Require branches to be up to date before merging
   - Require conversation resolution before merging
   - Do not allow bypassing the above settings
4. **Approvals**: GitHub does not let the author of a PR approve their own PR. If you work alone,
   leave *Required approvals* at 0 and treat `/review-pr` plus the ticked Reviewer section as the
   review. As soon as a second person joins, set *Required approvals* to 1.
5. Run `make issues` once (needs `gh auth login`) to create labels, milestones and all story issues.
