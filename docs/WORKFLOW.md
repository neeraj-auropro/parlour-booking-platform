# Workflow

How every piece of work moves from an issue to `main`. No step is optional.

## Branches

```
main ────────────●──────────────────────●───────────  production; default branch; only release and hotfix PRs
                 ▲ release PR (tier)    ▲
dev ──────●──●───┴──●──●──●──────●──●───┴──────────  integration; story PRs land here
           \  ▲      \    ▲
            story/FND-001-repo-scaffold   story/FND-003-design-tokens   …  one branch per story
```

| Branch | Cut from | Merges into | Purpose |
|---|---|---|---|
| `story/<KEY>-<slug>` | latest `dev` | `dev` | One story. Name is fixed in the story file. |
| `plan/<topic>` | `dev` | `dev` | Changes to `tools/catalogue.py` and the generated plan |
| `fix/<topic>` | `dev` | `dev` | A bug against a merged story (link the `[BUG]` issue) |
| `chore/…`, `docs/…` | `dev` | `dev` | Tooling and documentation |
| `dev` | — | `main` | Release at the end of each tier, tagged `tier-S0`, `tier-S1`, … |
| `hotfix/<topic>` | `main` | `main`, then `dev` | Urgent production fix only |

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
| 6 | **PR** | `/raise-pr <KEY>` | PR into `dev` using the template, `Closes #N` | CI green: plan integrity, PR policy, app checks |
| 7 | **Review** | `/review-pr <N>` | Findings as PR comments; fixes pushed to the same branch | Reviewer boxes ticked |
| 8 | **Merge** | GitHub: *Squash and merge* | *Sync issue status* closes the issue and flips later issues to `status:ready`; the story branch is kept for history | Rules in D-004 followed (no branch protection) |

## Changing the plan

Never edit generated files (`specs/**/*.md`, `mocks/stories/*`, `mocks/developer-board.html`).
Edit `tools/catalogue.py` on a `plan/…` branch, run `make generate && make lint-plan`, open a PR,
then `make issues` after it merges. If a story in progress is affected, record it as a clarification.

## When something is unclear

Stop. Open a `[CLAR]` issue quoting the exact line, add it to `knowledge/clarification-index.md`,
and continue only after it is answered. Guessing is a defect.

## Releases

At the end of each tier: open a PR `dev → main` titled `Release tier-S<n>`, run a full manual
pass on a real Android phone and an iPhone, merge with *Create a merge commit* (not squash, so
`dev` and `main` keep a shared history), then tag `tier-S<n>` on `main`.

## One-time GitHub setup (done 2026-11-26; see D-004 and D-005)

Matches the team's reference repository `auropro-hyd/predictive-maint-platform`.

1. **Default branch: `main`.** Integration branch `dev` is cut from `main`.
   Because story PRs target `dev`, GitHub does not act on `Closes #N`; the *Sync issue status*
   workflow closes a story's issue once its review file reaches `Status: Done` on `dev`.
2. **Settings → General → Pull Requests**: merge commits, squash merging and rebase merging all
   allowed; *Automatically delete head branches* **off** (story branches are kept for history).
   By rule: story, plan, fix, chore and docs PRs use *Squash and merge*; releases use a merge commit.
3. **Branch protection: not available** on a private repository with a free account (D-004).
   The rules are followed by process: no direct pushes to `main` or `dev`; merge only with
   `Plan integrity`, `PR policy` and `App checks` green and every conversation resolved.
4. **Approvals**: GitHub does not let the author of a PR approve their own PR. While working alone,
   `/review-pr` plus the ticked Reviewer section is the review.
5. Run `python tools/run.py issues` once (needs `gh auth login`) to create labels, milestones and all story issues.
