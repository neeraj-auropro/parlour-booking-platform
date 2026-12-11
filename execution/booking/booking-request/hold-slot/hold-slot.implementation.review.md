# Implementation review: BKG-004 Hold the slot while pending
**Status**: In progress
**Branch**: story/BKG-004-hold-slot  ·  **Issue**: #31  ·  **PR**: —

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
