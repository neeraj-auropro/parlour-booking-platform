# Implementation review: BKG-014 Set how many customers per slot
**Status**: Done
**Branch**: story/BKG-014-set-capacity  ·  **Issue**: #25  ·  **PR**: #107

## Plan

### Approach
- **Setting**: a "Customers at the same time" card on Settings → Booking rules (prototype `#owner-rules`, which
  lists BKG-014), editable like the other rules: a whole number from 1 to 20 saved as `settings/parlour.capacity`
  (C-020; default 1). Reads "One at a time" or "Up to 2 at once"; says "Lowering it never cancels bookings
  already made."
- **Effect (AC-1, AC-2)**: already wired: the time picker, the review screen and the request transaction use
  `daySlots`, which marks a start full when the holds at some moment reach the capacity (BKG-004/005); the owner's
  confirm check uses it too (BKG-007).
- **V-1**: saving touches only `capacity`; no booking or hold is changed, so lowering it only affects new requests.
- **Rules**: owner only; `capacity` must be a whole number 1–20 when it changes.

### Tests
| ID | Test | Level |
|---|---|---|
| AC-1 | `AC-1: with capacity 1, a booking at 16:00 makes 16:00 unavailable to everyone else` | unit + e2e |
| AC-2 | `AC-2: with capacity 2, one booking at 16:00 leaves room for one more customer` | unit + screen + rules + e2e |
| V-1 | `V-1: lowering capacity never cancels existing bookings; it only affects new requests` | screen + rules + e2e |

### Out of scope
Per-service capacity, staff assignment.

### Approval
Approved under the standing approval of 2026-12-04 (D-007). Plan written 2026-12-12.

## Built
- Settings → Booking rules: "Customers at the same time" card ("One at a time" / "Up to 2 at once"), edited like
  the other rules (whole number 1–20), "Lowering it never cancels bookings already made; it only affects new
  requests."; saving writes only `settings/parlour.capacity` (`rulesStore.saveCapacity`, `mergeFields`).
- `firestore.rules` `capacityOk`: owner only (as before for settings); a changed capacity must be a whole number
  1–20.
- Availability, the request transaction and the owner's confirm check already use the capacity (BKG-004/005/007).

## Proved
| ID | Test | Result |
|---|---|---|
| AC-1 | unit `availability.test.ts` "AC-1: with capacity 1, a booking at 16:00 makes 16:00 unavailable to everyone else"; e2e (back to 1, 4:00 PM shows full) | pass |
| AC-2 | unit (capacity 2: room for one more; two bookings fill it), screen `rules.test.tsx` (card, 0 / 21 / 1.5 refused, 2 saved through `saveCapacity` only), rules `tests/rules/set-capacity.test.ts` (owner only for every identity; 0, 21, 1.5, "2" refused), e2e (owner sets 2; a visitor can still pick 4:00 PM though it is held) | pass |
| V-1 | screen (the note), rules (bookings and holds unchanged after lowering), e2e (after lowering to 1 the existing hold is still there, only its time shows full) | pass |

The availability unit tests passed before this story (the logic came with BKG-004); the screen, rules and e2e
tests failed first. **Mutations** (each failed a test): any number allowed, 0 allowed, up to 50 allowed.

## Verified
| Item | Evidence |
|---|---|
| ui: prototype `#owner-rules` | `screenshots/` Booking rules with the capacity card, Android and iPhone |
| ui: states / a11y | editing, range errors (described), saved message, focus back to Change (shared with the other rules); axe |
| data | rules updated in this PR; owner-only; only `capacity` written |
| process: checks | `npm run check`; build ok; `npm run test:rules` 86 tests; capacity, booking-rules and request-rules e2e 6/6 |

## Review fixes (PR #107 review: nothing must-fix)
- Rules test: a broken stored capacity (0) never blocks saving other settings, and re-saving it unchanged is
  allowed; a new broken value is still refused.
- Screen and rules test titles now say exactly what they check (AC-1/AC-2/V-1 themselves are proved by the
  availability tests and the e2e); a refused capacity save has its own message.
- Server-side capacity for holds is not enforced by the rules (C-040: the transaction and the owner's confirm
  check do it) — already on record.
