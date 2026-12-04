# D-004: Private repository without branch protection

**Date**: 2026-11-26 · **Status**: Accepted

The repository stays **private** on a free GitHub account. GitHub refuses branch protection on
private repositories without GitHub Pro (`HTTP 403: Upgrade to GitHub Pro or make this repository
public to enable this feature.`). Pro needs a card and costs money, which breaks D-001.

Consequence: step 3 of "One-time GitHub setup" in `docs/WORKFLOW.md` cannot be applied. CI
(`Plan integrity`, `PR policy`, `App checks`) still runs on every PR, but GitHub will not block a
merge or a direct push. The rules are enforced by process instead:

- Never push directly to `main` or `dev`; every change goes through a PR.
- Merge only when all three checks are green and every conversation is resolved.
- Story, plan, fix, chore and docs PRs: *Squash and merge*. Releases (`dev → main`): merge commit.
- `/review-pr` and the ticked Reviewer section stand in for required review.

From FND-002 (C-007, 2026-12-04): merges go through `python tools/run.py merge <PR>`, which
refuses while any check is failing, running or missing, and applies the merge method above.

Revisit if the repository is made public or the account gains branch protection.
