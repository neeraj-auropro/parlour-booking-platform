---
description: Step 5 — verify a built story against every item in its checklist, with evidence
argument-hint: <story key>
---

# Verify a story

Read and follow `docs/AI-RULES.md` throughout. Resolve `$ARGUMENTS` to exactly one story key (e.g. `BKG-003`) using `specs/STORY-INDEX.md`; if it matches none or several, list candidates and stop.

Verification is **read-and-run only**: do not fix anything. Report findings; fixing is a separate step.

## For every item in §9 of the story, in order
Record one row: **item · verdict (✅ met / ❌ unmet / ⚠️ unclear) · evidence**.
Evidence is a command and its output, a test name and its result, or a file path and line.

### Acceptance criteria and traps
- Find the test whose title starts with the ID. Read it: does it assert the behaviour the
  Gherkin describes, including every `Then`/`And`? A test that only checks "no error" is ❌.
- Temporarily revert or break the implementation line it guards (`git stash` a minimal change)
  and confirm the test fails, then restore. Record that it did.

### Standard checks
- **ui**: run Playwright at 360 px Android and iPhone viewports in light and dark; capture
  screenshots of every state; compare with the prototype screen; check console for errors;
  tab through every control; check reduced motion.
- **data**: run rules tests; read every changed rule and ask "who else could read or write this?";
  confirm transactions and server timestamps in the code.
- **job**: run the job twice for the same event and show nothing duplicates; check time-zone handling.
- **infra**: run the documented commands from a clean clone (`git clone` into a temp folder).

### Process
- `git diff develop...HEAD --stat`: every changed file is justified by the plan. Anything else is ❌ (scope).
- No generated file edited by hand (`make generate && git diff --exit-code`).
- No skipped tests, `.only`, `@ts-ignore`, `eslint-disable` or `any` added.

## Result
Write the table into the review under `## Verified`. Only if **every** row is ✅, set
`**Status**: Done`, run `make generate`, and commit `<KEY>: verification`. Otherwise list what must
be fixed and leave Status as In progress.
