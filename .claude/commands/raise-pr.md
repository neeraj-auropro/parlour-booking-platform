---
description: Step 6 — open the pull request for a verified story
argument-hint: <story key>
---

# Raise a PR

Read and follow `docs/AI-RULES.md` throughout. Resolve `$ARGUMENTS` to exactly one story key (e.g. `BKG-003`) using `specs/STORY-INDEX.md`; if it matches none or several, list candidates and stop.

## Preconditions — stop if any fails
- Review file says `**Status**: Done` with a complete `## Verified` table.
- `git fetch origin && git rebase origin/develop` succeeds; if conflicts touch another story's
  files, stop and ask. Re-run tests after rebasing.
- `make generate && git diff --exit-code` is clean; `make lint-plan` passes.

## Open it
1. `git push -u origin <branch>`
2. Build the body from `.github/pull_request_template.md`: real evidence pasted, deviations
   ("None" or clarification IDs), and the §9 checklist with ticks matching the `## Verified` table.
   Leave the Reviewer section unticked.
3. `gh pr create --base develop --title "[<KEY>] <title>" --body-file <file>`
4. `gh pr checks --watch` and report the result. If a check fails, show the log; do not mark
   anything as passing that didn't.
5. Tell the person to run `/review-pr <number>`.
