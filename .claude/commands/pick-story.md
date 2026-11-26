---
description: Step 1 — pick a READY story, claim its issue and create its branch
argument-hint: <story key, e.g. FND-001> (or empty to list READY stories)
---

# Pick a story

If `$ARGUMENTS` is empty, run `make check-deps` and list only READY stories with their issue
numbers (`gh issue list --label status:ready`), then stop and let the person choose.

Read and follow `docs/AI-RULES.md` throughout. Resolve `$ARGUMENTS` to exactly one story key (e.g. `BKG-003`) using `specs/STORY-INDEX.md`; if it matches none or several, list candidates and stop.

1. Run `make check-deps STORY=<KEY>`. If not READY, show what it waits on and **stop**.
2. Find the issue: `gh issue list --state open --search "<KEY> in:title" --json number,title`.
   Exactly one must match; otherwise stop and report.
3. Confirm the working tree is clean (`git status --porcelain` empty). If not, stop.
4. `git switch develop && git pull --ff-only`, then `git switch -c <branch from the story file>`.
5. `gh issue edit <N> --add-assignee @me --add-label status:in-progress --remove-label status:ready`
6. Report: key, issue number, branch, and the paths of the story file and demo page. Then tell the
   person to read both and run `/plan-story <KEY>`.
