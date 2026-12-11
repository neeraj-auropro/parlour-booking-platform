# Implementation review: BKG-004 Hold the slot while pending
**Status**: In progress
**Branch**: story/BKG-004-hold-slot  ·  **Issue**: #31  ·  **PR**: #102

## Plan

### Approach
- **Holds by booking (C-040, replaces the C-035 shape)**: `slots/{date}.holds[bookingId] = { start: "HH:MM",
  minutes }`. Rules cannot loop, so they could never check that a write raised exactly the steps a booking
  covers (C-035); one entry per booking can be checked exactly: same date, start and length as the booking
  being created in the same write, by the same customer. No names or numbers (ACC-007).
- **Written with the request**: `firebaseBookingStore.request` writes the booking and its hold in one batch;
  the rules refuse a booking without its hold and a hold without its new booking, so neither can exist alone.
  BKG-005 turns this into a transaction that re-checks the time first (its AC and V-2).
- **Shown as taken (AC-1)**: `daySlots` takes the holds and marks a start time full when, at some moment of
  its duration, the holds overlapping it reach the capacity (C-020, default 1). The time picker and the review
  screen already use `daySlots`, so 16:00 shows greyed out for everyone else, live.
- **Released later**: decline (BKG-008), expiry (BKG-011, Worker) and cancel (BKG-012) remove the entry; this
  story only adds it. No client may change or remove another booking's hold.

### Files
- `firestore.rules`: `slots/{date}` create/update by a signed-in customer only to add her new booking's hold;
  `bookings` create requires `getAfter(slots/{date}).holds[id]` to match.
- `web-ui/src/booking/availability.ts` (`Holds`, overlap-at-any-moment check), `firebaseSlotStore.ts`
  (`watchHeld` reads `holds`), `firebaseBookingStore.ts` (batch), `slotStore.ts` types; seed/sample data,
  e2e helpers and tests that wrote `held`.

### Tests
| ID | Test | Level |
|---|---|---|
| AC-1 | `AC-1: a Requested booking at 16:00 makes 16:00 unavailable to everyone else` | unit (availability) + rules + e2e |

Rules: hold without booking, booking without hold, someone else's booking, wrong start/length, changing or
removing another hold, extra fields — all refused; signed out refused; everyone can read.

### States
No new screens. The time picker shows the held time greyed out (BKG-002 states).

### Out of scope
Re-checking the time inside a transaction and "just taken" handling (BKG-005); releasing holds (BKG-008,
BKG-011, BKG-012); capacity setting (BKG-014).

### Approval
Approved under the standing approval of 2026-12-04 (D-007) and the 2026-12-11 instruction to decide by market
practice and technical need. Plan written 2026-12-12.

## Built
- `firestore.rules`: `slots/{date}` create/update only adds the hold of a booking created in the same write
  (`newHoldOnly`, `holdOfNewBooking`: exactly one new key, named in `lastHold`, the booking new and on that day);
  `bookings` create requires its matching hold (`holdWritten`). No client can change or remove a hold.
- `src/booking/availability.ts`: `Hold`/`Held` by booking id; a start is full when, at some moment of the visit,
  the holds at that moment reach the capacity (C-040).
- `firebaseSlotStore.ts` reads `holds`; `firebaseBookingStore.ts` writes booking + hold in one batch.
- Sample data, e2e helpers and existing tests moved to the new shape.

## Proved
| ID | Test | Result |
|---|---|---|
| AC-1 | unit `src/booking/availability.test.ts` "AC-1: a Requested booking at 16:00 makes 16:00 unavailable to everyone else" (+ capacity counts holds at the same moment); rules `tests/rules/hold-slot.test.ts` (booking and hold together allowed for guest and customer, readable by everyone; booking without hold, hold without booking, wrong start/length/day, other id, extra fields, named wrong booking, someone else's booking, two holds, changing or removing another hold, an existing booking, a copy on another day, signed out — all refused); e2e `e2e/hold-slot.spec.ts` (another customer's open screen greys 4:00 PM out without a refresh; a new visitor sees it full) | pass |

Tests failed before the implementation (old shape; slot writes refused). **Mutations** (each failed a test): booking
without hold allowed; existing booking accepted; hold on another day; extra keys; extra changed keys. Three checks
in the hold rule that the booking rule already guarantees (hers, Requested, same start and length) were removed
as redundant. A harness note: `allowed`/`denied` do not reset data, so each refused case uses a new booking id.

## Verified
| Item | Evidence |
|---|---|
| ui: prototype `#book-slots` / `#book-confirm` | `screenshots/` held time greyed out for another customer; light/dark; Android/iPhone |
| ui: states / a11y | unchanged screens (BKG-002/003 states); full times are disabled buttons named "… full" |
| data | rules in this PR; rules tests for signed out, guest, customer, other customer, owner reads; booking and hold in one write; no personal data in `slots` (ids, times, lengths only) |
| process: checks | `npm run check` 225 tests; build ok; `npm run test:rules` 76 tests; hold, request and slots e2e 18/18 on android and iphone |

## Deviations
- **C-040**: holds stored per booking with `lastHold` naming the newest (rules cannot read a key out of a set);
  replaces the C-035 counts. Rules cannot prove two holds don't overlap: BKG-005's transaction re-checks.

## Review fixes (PR #102 review: nothing must-fix)
- The rules test is titled for what rules enforce (every request carries its hold; everyone reads it; no one
  removes it); refusing a second overlapping request is BKG-005. New refused cases: removing a hold with
  `deleteField`, and rewriting the whole day without merge (which would drop others' holds).
- Unit test: a hold starting before opening still fills the time it runs into.
- e2e closes both extra browsers and deletes the booking it made, even on failure.
- Rule comment: slot documents hold only `holds` and `lastHold`; a story adding a field must widen the rule.
- Package minutes can still be inflated by someone calling Firestore directly, now visible publicly as a hold:
  recorded in C-040 as an accepted risk with the owner-side checks (BKG-006/008) and the fix if it is ever abused.
