# D-005: Branch model matches the team reference repository

**Date**: 2026-11-26 · **Status**: Accepted

Repository settings copy `auropro-hyd/predictive-maint-platform`, as the person asked:

- Default branch **`main`**; integration branch **`dev`** (renamed from `develop`).
- Merge commits, squash merging and rebase merging all allowed.
- *Automatically delete head branches* off, so every `story/…` branch stays visible for history.

Conventions on top of those settings:

- Story, plan, fix, chore and docs PRs target `dev` and use *Squash and merge*.
- Releases (`dev → main`) use a merge commit so the two branches keep a shared history.
- Because story PRs do not target the default branch, `Closes #N` does nothing on merge. The
  *Sync issue status* workflow (`tools/gen-issues.py --sync-status`) closes a story's issue once
  its implementation review is `Status: Done` on `dev`.
