# Implementation review: BKG-013 Reschedule a booking
**Status**: In progress
**Branch**: story/BKG-013-reschedule-booking  ·  **Issue**: #40  ·  **PR**: —

## Plan

### Approach
- **Ask (AC-1)**: on her confirmed booking, outside the cut-off (SET-011), **Change time** opens a picker (booking
  days and the free start times that fit her services; her own time not counted). One transaction sets
  `reschedule: { date, start, requestedAt: server time }` on the booking and holds the new time under the key
  `<id>~new` on that day; the original hold stays, so her confirmed time is still hers while the owner decides.
- **Owner decides**: Requests shows "Reschedule requests" with **Approve** (the booking moves: date and start
  become the new ones, the original hold goes, the `~new` hold becomes the booking's hold) and **Decline** (the
  request and its `~new` hold are removed).
- **V-1**: declining leaves the confirmed booking exactly as it was (status, date, start, hold).
- **Rules**: she may add `reschedule` only to her own Confirmed booking outside the cut-off (server clock), with
  server time; and only the matching `~new` hold; the owner approves or declines (only those fields).

### Tests
| ID | Test | Level |
|---|---|---|
| AC-1 | `AC-1: picking a new free time sends a reschedule request and keeps the original slot held` | unit + rules + e2e |
| V-1 | `V-1: if the owner declines the reschedule, the original confirmed booking remains as it was` | unit + rules + e2e |

### Out of scope
Rescheduling requests not yet confirmed (she can cancel and book again), expiry of unanswered reschedules
(recorded as C-046 follow-up), notifications.

### Approval
Approved under the standing approval of 2026-12-04 (D-007). Plan written 2026-12-12.
