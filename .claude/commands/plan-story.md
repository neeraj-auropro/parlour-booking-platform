---
description: Step 3 — write the implementation plan into the review file and wait for approval
argument-hint: <story key>
---

# Plan a story

Read and follow `docs/AI-RULES.md` throughout. Resolve `$ARGUMENTS` to exactly one story key (e.g. `BKG-003`) using `specs/STORY-INDEX.md`; if it matches none or several, list candidates and stop.

## Read, in this order
1. The story file — all ten sections
2. Its demo page (`mocks/stories/<KEY>-<slug>.html`) and prototype screen (story §6)
3. `specs/architecture.md`, `specs/technology.md`, `CONTRIBUTING.md`
4. `knowledge/clarification-index.md`, `memory/MEMORY.md`
5. The current code the story will touch — read it, don't assume it

## Confirm before planning
- On branch `story/<KEY>-<slug>`; `make check-deps STORY=<KEY>` shows READY.
- List every question or contradiction. If any would change behaviour, **stop** and ask; offer to
  draft a `[CLAR]` issue. Do not plan around a guess.

## Write the plan
Create `<review path from story>` with `**Status**: In progress` and a `## Plan` section containing:

| Part | Content |
|---|---|
| Approach | The design in a few sentences, and why |
| Files | Every file to create or change, with one line each on what changes |
| Data & rules | Collections/fields read and written; rule changes; transactions |
| Tests | One row per AC/V ID: test file, test title (starting with the ID), what it asserts, level |
| States | Loading / empty / error / success behaviour (UI stories) |
| Risks | What could go wrong and how the tests catch it |
| Out of scope | Things deliberately not done, each pointing to the story that does them |

Every library API named in the plan must exist in the installed version — check it.

Then show the plan and **stop**. Do not write code until the person says the plan is approved.
Record the approval (date, who) in the plan.
