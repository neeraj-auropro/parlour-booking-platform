# Implementation review: SET-003 Edit a service
**Status**: Done
**Branch**: story/SET-003-edit-service  ·  **Issue**: #19  ·  **PR**: #91

## Plan

### Approach
- Each service on Settings → Services gets **Edit**; the same form as Add opens filled in (name, category,
  price, duration) with **Save changes**. Sent without waiting for the server; a refusal is reported.
- **AC-1 / V-1**: editing writes only `services/{id}`. A booking keeps the price it was made at (BKG-003
  stores a price snapshot — C-024); nothing here reads or writes bookings, and the rules test proves an
  existing booking is unchanged after a price edit. "New bookings use the new price" is proved at the data
  level (the service now reads the new price).
- **C-022 (rest)**: the duration is checked against the slot step only when it changes — in the form and in the
  rules — so an older service still saves after the step changes.

### Tests
| ID | Test | Level |
|---|---|---|
| AC-1 | `AC-1: the owner changes a price; new bookings use it and existing bookings keep theirs` | unit + rules + e2e |
| V-1 | `V-1: changing a service never rewrites the price stored on bookings` | rules |

### Approval
Approved under the standing approval of 2026-12-04 (D-007).

## Built
- **Edit** on every service (Settings → Services): the add form opens filled in, **Save changes**; sent
  without waiting for the server; "Saved NAME."; focus returns to that service's Edit button; a refusal is
  reported. Moving a service to another category puts it last there; visibility is kept.
- `ServiceStore.update` writes only `services/{id}`.
- C-022 (rest): duration checked against the slot step only when it changes — form (`checkService(…,
  keepMinutes)`) and rules (`validService(d, checkStep)`).

## Proved
| ID | Test | Result |
|---|---|---|
| AC-1 | unit `services.test.tsx` "AC-1: the owner changes a price; new bookings use it and existing bookings keep theirs" (+ older service after a step change); rules `tests/rules/edit-service.test.ts` (owner's new price is what a reader gets; customer refused; step-change case); e2e `e2e/edit-service.spec.ts` (price edited in the app, read by a signed-out query) | pass |
| V-1 | rules "V-1: changing a service never rewrites the price stored on bookings" (booking unchanged after a price and name edit; no client may write bookings) | pass |

Unit tests and the C-022 rules test failed before the change. **Mutations**: always checking the step (rules,
UI) and "edit adds a new service" fail tests.

## Verified
| Item | Evidence |
|---|---|
| ui | `screenshots/` edit form, light/dark, Android/iPhone; states as SET-002 |
| data | rules tests; bookings untouched |
| process: checks | `npm run check` 121 tests; `npm run test:rules` 52 tests; services/hide/edit e2e 10/10 |

## Deviations
- **C-024**: "new bookings use the new price, existing keep theirs" relies on BKG-003 storing a price snapshot
  on each booking (architecture: "price snapshot"); proved here at the data level.
- Polish: the edit form opens below the list (focus moves into it, so the phone scrolls to it).

## Review fixes (PR #91)
| Finding | Fix | Proof |
|---|---|---|
| Must: saving an edit could undo a show/hide change (wrote `visible`/`order` from when the form opened) | edit sends only the form's fields (name, category, price, minutes; `order` only when the category changes), read against the live list | unit "AC-1: hiding a service while its edit form is open is not undone by saving"; AC-1 unit asserts the partial update |
| Should: focus found by label could miss after a rename or duplicates | focus returns by service id (`data-edit-service`), retried as the live list updates, then cleared | unit "AC-1: renaming returns focus to that service…" |
| Should: form did not take focus when switching Add → Edit or Edit A → Edit B | `key` on the form, so the Name field takes focus each time | same unit test |
| Should: service deleted elsewhere while editing | save finds no live service → form closes, "NAME no longer exists." | code |
| Should: V-1 had no e2e | e2e "V-1: changing a service never rewrites the price stored on bookings" (seeded booking keeps ₹1200 after two price edits) | e2e 12/12 (services, hide, edit) |
| Note: story mentions "description" but services have none | raised as **C-025** | — |
