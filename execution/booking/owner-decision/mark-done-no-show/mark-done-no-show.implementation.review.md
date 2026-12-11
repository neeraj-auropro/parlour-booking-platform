# Implementation review: BKG-010 Mark done or no-show
**Status**: Done
**Branch**: story/BKG-010-mark-done-no-show  ·  **Issue**: #37  ·  **PR**: #109

## Plan

### Approach
- **Screen** `/owner/booking/:id` (prototype `#owner-booking`): the customer's name and status, day · time ·
  length, services, total, a WhatsApp link to her number, and **Mark done** / **No-show** for a confirmed booking.
  Before its start time the buttons are replaced by "You can mark it from 4:00 PM" (V-1).
- **Done (AC-1)**: `status: 'done', doneAt: server time`. Done bookings are what earnings add up (ADM-005). Her
  booking page then shows "Thanks for visiting!" and **Leave a review** (`/booking/:id/review`, built by CX-012).
- **No-show (AC-2)**: `status: 'no-show', noShowAt: server time`, and `customers/{uid}.noShows` goes up by one in
  the same write, so it is recorded against her (ADM-003 shows it).
- **Rules**: owner only; only a Confirmed booking; only these fields; server time; and only once its start time
  has passed by the server's clock. On `customers` the owner may only add one to `noShows`.
- **C-043 (practical)**: the owner reaches this screen from Today (ADM-001, which this story unblocks); until then
  it opens by link. The review form itself is CX-012.

### Tests
| ID | Test | Level |
|---|---|---|
| AC-1 | `AC-1: marking a past confirmed booking Done counts it toward earnings and invites the customer to review` | unit + rules + e2e |
| AC-2 | `AC-2: marking a past confirmed booking No-show records it against the customer` | unit + rules + e2e |
| V-1 | `V-1: a booking cannot be marked Done before its start time` | unit + rules |

### Out of scope
Today list and calendar (ADM-001/002), earnings view (ADM-005), the review form (CX-012), customer records (ADM-003).

### Approval
Approved under the standing approval of 2026-12-04 (D-007) and the 2026-12-11 instruction. Plan written 2026-12-12.

## Built
- `src/owner/booking/OwnerBooking.tsx` (route `/owner/booking/:id`, owner chunk): name and status chip, day ·
  time · length, services, total, note, WhatsApp link (`wa.me/91…`); for a confirmed booking after its start,
  **Mark done** / **No-show** with a saved message; before its start "You can mark it from 4:00 PM." (re-checked
  every minute); failure with retry; "Booking not found".
- `ownerBookingStore.ts` / `firebaseOwnerBookingStore.ts`: live booking + customer; `markDone`; `markNoShow`
  (booking and `customers/{uid}.noShows + 1`, `lastNoShow`, in one batch).
- Customer booking page: Done → "Thanks for visiting!" and **Leave a review** (`/booking/:id/review`, a CX-012
  placeholder route); No-show → "Missed appointment" with Book again.
- `firestore.rules`: bookings `closing` (owner; Confirmed only; after the start by the server's clock; Done with
  `doneAt`, or No-show with `noShowAt` and the customer's count exactly +1 in the same write); customers
  `noShowCounted` (owner; only `noShows` / `lastNoShow`; the named booking becomes No-show in this write).

## Proved
| ID | Test | Result |
|---|---|---|
| AC-1 | screen `src/owner/booking/booking.test.tsx`, customer `status.test.tsx` (Thanks for visiting, Leave a review), rules `tests/rules/mark-done.test.ts` (owner only for every identity; no other field; server time; only Confirmed), e2e `e2e/mark-done.spec.ts` (Mark done → status Done) | pass |
| AC-2 | screen, rules (booking + count together; +2 refused; count without a booking refused; booking without the count refused; her own details still editable after a no-show; she can't clear her count), e2e (No-show → status and count 1) | pass |
| V-1 | screen (before the start: message, no buttons), rules (Done and No-show refused before the start), e2e (future booking: no buttons) | pass |

Tests failed before the implementation. **Mutations** (each failed a test): no start check, any status, other
fields, phone time, count not tied to the booking's write, booking marked without the count. Two checks that
only guard the owner's own app (which customer's count; a booking counted twice) could not be told apart from
other refusals in the emulator and were removed; recorded in C-043 as owner-only and accepted.

## Verified
| Item | Evidence |
|---|---|
| ui: prototype `#owner-booking` | `screenshots/` booking with Mark done / No-show, Android and iPhone (Customer history link is ADM-003) |
| ui: states / a11y | loading, not found, error + retry, before start, buttons, busy, saved, failure; axe |
| data | rules updated in this PR; rules tests for every identity; server time; booking and count in one batch |
| process: checks | `npm run check` 272 tests; build ok; `npm run test:rules` 92 tests; mark-done, confirm and cancel e2e pass (owner-sign-in reload on local iPhone is a known local-only flake, also on dev) |

## Deviations
- C-043: reached from Today (ADM-001) once built; the review form is CX-012.

## Review fixes (PR #109 review: nothing must-fix)
- The no-show count can't be rewritten on its own: the named booking must turn from Confirmed to No-show in the
  same write (tests: naming an already-missed booking, with +1 or reset to 0, refused; a removal of that check
  failed them).
- A mark the server refuses (her phone's clock ahead, or the booking changed) says so instead of blaming the
  connection; No-show shows a spinner too.
- The test that she can't clear her own count now sends otherwise valid details, so only the count is refused.
- A booking without a customer profile can't be marked No-show: accepted, as a request can only be sent after her
  details are saved (BKG-003).
