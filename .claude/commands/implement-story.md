---
description: Step 4 — build an approved story, tests first, strictly within scope
argument-hint: <story key>
---

# Implement a story

Read and follow `docs/AI-RULES.md` throughout. Resolve `$ARGUMENTS` to exactly one story key (e.g. `BKG-003`) using `specs/STORY-INDEX.md`; if it matches none or several, list candidates and stop.

## Preconditions — stop if any fails
- On the story's branch; working tree state understood.
- The review file has a `## Plan` with a recorded approval.
- `make check-deps STORY=<KEY>` shows READY.

## Build
For each AC and V item, in order:
1. Write the test exactly as named in the plan (title starts with the ID).
2. Run it and **show it failing for the right reason**. A test that passes before the change proves nothing.
3. Write the minimum code to make it pass, following the plan.
4. Run it and show it passing.
5. Commit: `<KEY>: <AC/V ID> <short description>`.

Data stories: rules change in the same commit as the code that needs them, with rules tests for
signed out, guest, customer, another customer and owner.

## If reality differs from the plan
Stop. Explain the difference. Update the plan only with the person's approval and record it.

## Finish
In `web-ui/`, run `npm run check` and `npm run build:check`, and `npm run test:rules` once `firebase.json`
exists (FND-006/007; D-006); paste the real output into the review
under `## Proved`. Then tell the person to run `/verify-story <KEY>`. Do **not** set Status: Done here.
