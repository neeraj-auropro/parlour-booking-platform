# Implementation review: BKG-009 Suggest a different time
**Status**: In progress
**Branch**: story/BKG-009-suggest-new-time  ·  **Issue**: #36  ·  **PR**: —

## Plan

### Approach
- **Owner suggests (AC-1)**: each request card gets **Suggest another time**. A dialog shows the booking days
  and, for the chosen day, the free start times that fit the request's length (`daySlots`, her own hold not
  counted). One transaction re-reads the request (still Requested) and the day (time still free), sets
  `status: 'suggested', suggestedDate, suggestedStart, suggestedAt: server time`, moves the booking's hold to the
  new time (so 17:30 is held) and removes it from the original time (so it reopens).
- **Customer answers**: her page shows "The parlour suggests another time — Wed 16 Dec at 5:30 PM instead of
  4:00 PM", by when to answer, **Accept** (becomes Confirmed at the new day and time; the hold is already there)
  and **No, thanks** (cancels the request and frees the suggested time — BKG-012's cancel).
- **No answer (V-1)**: the expiry job (BKG-011) also expires suggestions not answered within the expiry setting,
  counted from `suggestedAt`, and frees the suggested time.
- **Rules**: owner suggests only a Requested booking (only those fields; server time); on `slots` the owner may
  set the hold of a booking being suggested in the same write, exactly at the suggested time; the customer may
  accept her own suggestion before it expires (date/start become the suggested ones; server time), or cancel it.

### Tests
| ID | Test | Level |
|---|---|---|
| AC-1 | `AC-1: suggesting 17:30 holds 17:30, reopens the original slot, and the customer can accept or decline` | unit + rules + worker + e2e |
| V-1 | `V-1: if the customer neither accepts nor declines before expiry, the suggested slot is released` | worker + emulator + rules |

### Decisions
C-045 (market practice): any free time in the booking window can be suggested; she has the same expiry time to
answer, counted from the suggestion; "No, thanks" cancels the request.

### Out of scope
Notifications (NTF), suggesting several times at once.

### Approval
Approved under the standing approval of 2026-12-04 (D-007) and the 2026-12-11 instruction. Plan written 2026-12-12.
