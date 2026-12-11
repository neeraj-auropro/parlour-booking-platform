# Implementation review: BKG-002 See available slots
**Status**: Done
**Branch**: story/BKG-002-show-available-slots  ·  **Issue**: #29  ·  **PR**: #100

## Plan

### Approach
- **Screen** `/book/slots` (prototype `#book-slots`), lazy: a strip of days (today up to the booking window,
  at most 60), closed days disabled ("Tuesday 15 closed" or the owner's reason); the free start times for the
  chosen services as buttons in 12-hour time, full ones greyed and disabled; closed hours shown with their
  reason; the booking-rules line; sticky bar with the chosen time and Continue (→ `/book/details`).
- **One pure function** `src/booking/availability.ts` `daySlots()` combines everything already built:
  `startTimes` (hours, step, duration, breaks — C-026), `openTimes`/`dayClosure`/`timeClosures` (blocks —
  C-032), `withinBookingWindow` (notice, window, past times — C-030), then marks a time full when any step it
  covers has `held >= capacity`.
- **Holds shape (C-035)**: `slots/{date}.held["HH:MM"]` counts bookings occupying the step that starts then;
  a booking covers every step of its duration. BKG-004 must write that shape. Capacity:
  `settings/parlour.capacity`, default 1 until BKG-014 (C-020).
- **Live (AC-2)**: `slots/{date}` for the chosen day is watched; if her chosen time fills up she is told and it
  is cleared. Settings, blocks and the menu are watched live too.
- **Selection**: from BKG-001 (`selectionTotals` on the live menu); none → "Pick a service first". The chosen
  time is kept in sessionStorage for the next steps.

### Data & rules
Reads `settings/parlour`, `blocks`, `slots/{date}`, menu collections — all public. No writes, no rule changes;
a rules test proves a signed-out customer can read all of it and cannot write slots.

### Tests
| ID | Test | Level |
|---|---|---|
| AC-1 | `AC-1: only start times where the whole duration fits are shown, and full times appear greyed out` | unit + screen + rules + e2e |
| AC-2 | `AC-2: a slot that becomes full greys out without a refresh` | screen + rules + e2e |
| V-1 | `V-1: a slot that fits only until closing time minus 10 minutes is not offered for a 15-minute service` | unit + rules + e2e |
| V-2 | `V-2: past times today are never shown` | unit + rules + e2e |

### States
Skeleton; load error + retry; nothing picked; closed day; fully booked day; no times left; "just taken" notice.

### Out of scope
Holding or requesting (BKG-003/004); capacity setting (BKG-014).

### Approval
Approved under the standing approval of 2026-12-04 (D-007) and the 2026-12-11 instruction to decide by market
practice.

## Built
- `src/booking/SlotsPage.tsx` (route `/book/slots`, lazy): day strip (closed days disabled with reason), free
  times in 12-hour form, full times greyed and disabled, closed hours with reason, rules line, sticky "Your time"
  bar with Continue (→ `/book/details`); "just taken" notice; "Pick a service first"; skeleton; error + retry.
- `src/booking/availability.ts`: `daySlots` (hours, break, step, duration, blocks, window/notice, holds vs
  capacity), `bookingDays` (today … window, at most 60 days), `timeLabel`.
- `slotStore.ts` (`readSlot`/`writeSlot`) and `firebaseSlotStore.ts` (`readSettings` with the same defaults as the
  owner screens; live settings, blocks, menu and `slots/{date}`).

## Proved
| ID | Test | Result |
|---|---|---|
| AC-1 | unit `src/booking/availability.test.ts`, screen `src/booking/slots-page.test.tsx`, rules `tests/rules/available-slots.test.ts`, e2e `e2e/available-slots.spec.ts` — "AC-1: only start times where the whole duration fits are shown, and full times appear greyed out" (break, closing, holds over the whole duration, capacity 2, blocks with reason, weekly day off; public reads for everyone) | pass |
| AC-2 | screen, rules (no client can change holds), e2e "AC-2: a slot that becomes full greys out without a refresh" (hold written while open → greyed, chosen time cleared with notice) | pass |
| V-1 | unit, rules, e2e "V-1: a slot that fits only until closing time minus 10 minutes is not offered for a 15-minute service" (closing 11:55: 11:30 offered, 11:45 not) | pass |
| V-2 | unit, rules, e2e "V-2: past times today are never shown" (notice 0: no time before now in parlour time) | pass |

Tests failed before the implementation (modules missing). **Mutations** (each failed a test): only the start
step checked for holds; capacity ignored; window/past ignored; blocks ignored; no 60-day cap; taken slot not
cleared; full times clickable.

## Verified
| Item | Evidence |
|---|---|
| ui: prototype `#book-slots` | `screenshots/` nothing picked; times with full ones greyed and one chosen; light/dark; Android/iPhone |
| ui: states / a11y | skeleton, error + retry, nothing picked, closed day, no times left, fully booked, just-taken notice; axe on the page |
| data | public reads only; rules test: holds unchangeable by any client; settings changeable only by the owner |
| process: checks | `npm run check` 209 tests; build ok; `npm run test:rules` 71 tests; slots e2e pass on android and iphone |

## Deviations
- **C-035**: holds shape `slots/{date}.held["HH:MM"]` = bookings occupying that step; BKG-004 counts a booking on
  every step it covers. Capacity read as `settings/parlour.capacity`, default 1 (C-020).
- **C-036 (market practice)**: times in 12-hour form; days shown up to the booking window, at most 60; the first
  day with times is chosen; full times stay visible but greyed (as salon apps show them).

## Review fixes (PR #100 review: nothing must-fix)
- **Her chosen time is re-checked against everything current** (holds, hours, blocks, rules, duration, clock),
  not only when holds change: a stale or invalid time is never shown as chosen and Continue stays unavailable
  ("… is no longer available" / "… was just taken"). Holds are watched for the day on screen and the day of
  her chosen time, so a fill on that day is noticed while she looks elsewhere. Continue waits until her
  time has been checked.
- **Holds checked by overlap**: a hold lasts one current step from its time, so holds written under an
  earlier opening time or step still count (erring towards busy). C-035 updated.
- **No flash of free times** while a day's holds load (skeleton "Checking free times").
- **The screen re-checks every minute**, so passing times disappear on an open screen (V-2).
- **Day buttons** carry the full date ("Wed 16 Dec"); closed days can be opened to read why they are closed.
- **V-2 e2e** runs on a fixed phone clock (14:07 on the test day), so it always checks something and never
  straddles midnight.
- Mutations on the fixes (each failed a test): stale slot kept; chosen day not watched; holds checked by start
  only; Continue enabled while unchecked.
