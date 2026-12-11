# Implementation review: BKG-014 Set how many customers at once
**Status**: In progress
**Branch**: story/BKG-014-set-capacity  ·  **Issue**: #25  ·  **PR**: —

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
