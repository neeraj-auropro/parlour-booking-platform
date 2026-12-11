# Implementation review: BKG-007 Confirm a booking
**Status**: In progress
**Branch**: story/BKG-007-confirm-booking  ·  **Issue**: #34  ·  **PR**: —

## Plan

### Approach
- **Confirm (AC-1)**: each card on Requests gets **Confirm**. The store reads what the decision needs once (the
  booking, that day's other bookings, blocked dates, capacity), checks it with `confirmProblem`, then sets
  `status: 'confirmed', confirmedAt: server time` in a transaction that re-reads the booking. The card leaves the
  list and a toast says "Confirmed: Sneha, Wed 16 Dec · 4:00 PM". The customer's status page (BKG-003) watches
  her booking, so it switches to "You're booked!" immediately.
- **Refused with the reason (V-1)**: expired ("This request expired at 2:20 PM, so it can't be confirmed"),
  cancelled ("Sneha cancelled this request"), already answered; and, from earlier decisions, a time inside a
  day off (C-032: "… is inside a day off (Family function)") or one that would exceed capacity with confirmed
  bookings (C-040: "Overlaps Priya's confirmed booking at 4:00 PM").
- **Rules**: only the owner may confirm, only `requested` → `confirmed`, only `status` and `confirmedAt` change,
  `confirmedAt` is the server time, and the request must not have expired by the server's clock
  (`createdAt + expiryHours > request.time`). Blocks and capacity are screen checks (rules cannot query).

### Tests
| ID | Test | Level |
|---|---|---|
| AC-1 | `AC-1: Confirm makes the booking Confirmed and the customer's status page updates immediately` | unit + rules + e2e |
| V-1 | `V-1: an expired or cancelled request cannot be confirmed; the owner is told why` | unit + rules + e2e |

### Out of scope
Decline (BKG-008), suggest (BKG-009), notifications (NTF), releasing holds of expired requests (BKG-011).

### Approval
Approved under the standing approval of 2026-12-04 (D-007) and the 2026-12-11 instruction. Plan written 2026-12-12.
