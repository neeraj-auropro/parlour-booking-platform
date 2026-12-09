# Implementation review: SET-002 Add a service
**Status**: Done
**Branch**: story/SET-002-add-service  ·  **Issue**: #18  ·  **PR**: —

## Plan

### Approach
- Settings hub gets a **Services** row → `/owner/settings/services` (prototype `#owner-services`): services
  grouped by category in menu order, each "name · N min · ₹price"; **Add a service** opens a form below the
  list: Name, Category (select), Price (₹), Duration (minutes, "in steps of N minutes").
  Show/hide switches are SET-004; editing is SET-003.
- **Checks (AC-2, V-1)**: every missing or invalid field says what is wrong; nothing is saved until all pass.
  Price and duration are whole numbers above 0; duration must be a multiple of the slot step
  (`settings/parlour.rules.slotStepMinutes`).
- **Rules**: a service must be exactly `{ name 1–60, categoryId of an existing category, price int 1–100000,
  minutes int 1–720 and a multiple of the slot step, order int ≥ 0, visible bool }`, owner-only writes.
- AC-1 "appears in the customer menu" (menu is BKG-001) is proved at the data level: a signed-out reader
  gets the new service right after the owner saves it.
- **Sample data (C-021)**: placeholder slot step 30 min clashed with placeholder 10/15-minute services; set to
  15 minutes and "Upper lip" to 15 minutes. The real step is a question for the person.

### Tests
| ID | Test | Level |
|---|---|---|
| AC-1 | `AC-1: she saves a service with name, category, price and duration and it appears in the menu` | unit + rules + e2e |
| AC-2 | `AC-2: a missing price or duration is named and nothing is saved` | unit + e2e |
| V-1 | `V-1: price and duration must be whole numbers above zero, and duration a multiple of the slot step` | unit + rules |

### Out of scope
Edit (SET-003), hide (SET-004), packages (SET-005), customer menu (BKG-001).

### Approval
Approved under the standing approval of 2026-12-04 (D-007).

## Built
- Settings hub: **Services** row → `/owner/settings/services` (`src/owner/services/OwnerServices.tsx`):
  services grouped by category in menu order ("15 min · ₹60"); **Add a service** form (Name, Category,
  Price ₹, Duration with "In steps of N minutes"); "Added …." and focus back on Add; save error keeps input.
- `checkService.ts` (field checks), `serviceStore.ts` / `firebaseServiceStore.ts` (live categories,
  services and slot step).
- Rules: `validService` (exact fields, name 1–60, existing category, price int 1–100000, minutes int 1–720
  and a multiple of `settings/parlour.rules.slotStepMinutes`, order int ≥ 0, visible bool).
- Sample data: slot step 15 min, "Upper lip" 15 min (C-021).

## Proved
| ID | Test | Result |
|---|---|---|
| AC-1 | unit `src/owner/services/services.test.tsx` "AC-1: she saves a service … and it appears in the menu"; rules `tests/rules/services.test.ts` (owner saves, then a signed-out reader gets it); e2e `e2e/services.spec.ts` AC-1 (saved in the app, then read by a signed-out query) | pass |
| AC-2 | unit "AC-2: a missing price or duration is named and nothing is saved" (+ name/category); rules (no price / no minutes refused); e2e AC-2 | pass |
| V-1 | unit (0, 99.5, 0 minutes, 20 minutes; hint follows the step); rules (0, −5, 99.5, "100", 0, 20, 37.5 minutes, unknown category, empty name, extra field); e2e V-1 | pass |

Unit and rules tests failed before the implementation. **Mutations** (each failed a test): no slot-step
check (rules, UI); no category-exists check; price any number; missing-price message removed; saved hidden.
Survived: removing `hasAll` — redundant, since the type checks already refuse a missing field (kept as
defence in depth).

## Verified
| Item | Evidence |
|---|---|
| ui: prototype `#owner-services` | `screenshots/` (list "name · min · ₹"; Add a service). The prototype's show/hide switch is SET-004 |
| ui: states | skeleton; empty "Add a category first"; per-category "No services yet"; field errors (screenshot 2); saving; added; save failed |
| ui: a11y | axe with errors shown (unit); labelled fields; focus back on Add |
| data | rules tests all identities via harness; ACC-002/ACC-006 rules tests now seed well-formed services |
| process: checks | `npm run check` 113 tests; `npm run test:rules` 45 tests; e2e services + evidence 10/10 |

## Deviations
- AC-1 "appears in the customer menu" proved at the data level (menu is BKG-001).
- C-021: placeholder slot step changed 30 → 15 minutes and "Upper lip" 10 → 15 so sample data obeys V-1.
- ACC-002 and ACC-006 rules tests updated to seed valid services/settings (services are now validated).

## Review fixes (PR #89)
| Finding | Fix | Proof |
|---|---|---|
| Must: app's fallback step (15) disagreed with the rules (no settings / no step / step 0 → every save refused) | rules `slotStep()` defaults to 15 when settings, the rules map or a valid whole step is missing; the app uses the same condition | rules "V-1: with no slot step set (fresh database, missing or zero), the default of 15 minutes applies"; mutation fails it |
| Should: save hung offline | sent without waiting for the server (like SET-001); form closes, "Added …"; a refusal shows "Couldn't save NAME. Try again." | unit "AC-1: with no connection the screen never hangs…"; mutation fails it |
| Should: focus stayed on Save after errors | focus moves to the first field with a problem | unit "AC-2: after a failed save, focus moves…"; mutation fails it |
| Should: rules test gaps | upper limits (price 100001, 735 min, 61-char name, order −1) and updates checked like creates | rules "V-1: upper limits hold, and updates are checked like new services" |
| Note: changing the slot step later would block editing/hiding older services | raised as **C-022** for SET-003/004/010 | — |
| Note: order computed without a transaction | one owner, single client; same as SET-001 — recorded, not a transaction | — |

Re-run: `npm run check` 115 tests; `npm run test:rules` 47 tests; services e2e 6/6.
