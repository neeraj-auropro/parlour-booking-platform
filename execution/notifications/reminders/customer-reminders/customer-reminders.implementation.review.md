# Implementation review: NTF-005 Appointment reminders
**Status**: Done
**Branch**: story/NTF-005-customer-reminders  ·  **Issue**: #45  ·  **PR**: —

## Plan

### Approach
- **The Worker's cron sends them.** The existing 5-minute cron (BKG-011) also runs `sendReminders` after expiring
  requests. It reads the **Confirmed** bookings dated today or tomorrow (parlour time) and pushes each reminder that
  is due, through NTF-004's sender (FCM; a fake in tests) to the customer's phones (`pushTokens/{customerId}`).
- **When (AC-1, C-071)**: two reminders per booking, 24 hours and 2 hours before its start (Asia/Kolkata, the
  Worker's own clock). Each is due from its time until the next one (24 h → 2 h before; 2 h → the start), so a
  late cron run still sends it, but never after the appointment. A reminder whose time had already passed when the
  booking was confirmed or moved (booked for later today, say) is skipped: no "tomorrow" reminder 3 hours before.
- **What (AC-1, C-072)**: title "Reminder: your appointment is tomorrow" / "… is today"; body = services · day and
  time · the parlour's name and area. Tapping opens a Google Maps search for the parlour (the same link as the home
  page's Get directions, C-049). `settings/parlour` has no street address yet (open question 7), so the name and
  area stand in for it until it has one.
- **Once each (AC-1, idempotent)**: before sending, the Worker creates `pushSent/remind_{booking}_{24h|2h}_{date}_{start}`
  only if it does not exist (Firestore precondition, as NTF-004). A second run, or two overlapping runs, send
  nothing extra.
- **Never the old reminder (V-1)**: only bookings that are Confirmed *now* are read, and the once-only key carries
  the booking's current day and time. A cancelled booking is no longer Confirmed. A rescheduled one has a new day
  and time, so its reminders follow the new time, and nothing fires at the old one.
- **Failures**: each failed send is retried once, and a gone phone is not retried (NTF-004). Anything still
  failing, and any error, is logged with the booking and counts only, never a token.
- The `mapsHref` helper moves from `home/homeData.ts` to `shared/maps.ts`, so the Worker can import it without the
  Firebase config. The home page keeps working unchanged.

### Needs the person
Nothing new. Really sending needs the same accounts as NTF-004 (C-066); tested with fakes and the emulator.

### Files
| File | Change |
|---|---|
| `web-ui/src/shared/reminders.ts` (new) | `dueReminders` (pure), `reminderMessage`, `sendReminders`, `restReminderStore` |
| `web-ui/src/shared/maps.ts` (new) | `mapsHref` (moved; `homeData.ts` re-exports it) |
| `worker/src/index.ts` | `runReminders` in the cron, after expiry; logging |
| tests below | |

### Tests
| ID | Level | Asserts |
|---|---|---|
| AC-1 | Worker unit + emulator | at 24 h and 2 h before, her phone gets the reminder with the address and map link; a second run sends nothing; not before, not after the start; a booking confirmed too late for one skips it |
| V-1 | Worker unit + emulator | cancelled → nothing; rescheduled → nothing at the old time, the reminder at the new time |

### Out of scope
Owner's morning summary (NTF-006), reminder preferences (C-018), an in-app bell item for reminders.

### Approval
Approved under the standing approval of 2026-12-04 (D-007). Plan written 2026-12-27.

## Built
- `web-ui/src/shared/reminders.ts`: `dueReminders` (pure: 24 h and 2 h windows, skips a reminder whose time passed
  before the booking became Confirmed at this time), `reminderMessage` (title today/tomorrow by parlour date; body =
  services · day and time · name, area; link = Google Maps search), `sendReminders` (today + tomorrow's Confirmed
  bookings; reads her phones, then records `pushSent/remind_{id}_{kind}_{date}_{HHMM}` only if new, then sends with
  one retry; errors leave it due for the next run), `restReminderStore` (status == confirmed AND date IN [today,
  tomorrow] — equality filters only, so no composite index; `since` = latest of `confirmedAt`, `rescheduledAt`).
- `web-ui/src/shared/maps.ts`: `mapsHref`, moved from `home/homeData.ts` (which re-exports it) so the Worker can use it.
- `worker/src/index.ts`: `backend()` shared by `pushDeps` and the new `reminderDeps`; `runReminders` (logs failures and
  errors with booking and counts only); the cron runs it every 5 minutes, independent of expiry.
- Decisions C-071 (times, windows, late runs), C-072 (address and map link).

## Review fixes (independent review: nothing must-fix)
- Fixed (should-fix): an **accepted suggestion** (BKG-009) becomes Confirmed with `acceptedAt`, never `confirmedAt`,
  so `since` was empty and a late "tomorrow" reminder could go out hours before. `since` now counts `acceptedAt` too.
  Emulator test: an accepted booking after its 24-hour time is not reminded. Mutation "acceptedAt ignored" (M12).
- Fixed (should-fix): a reminder recorded as sent could be lost when every send failed (FCM down, request limit).
  Now the record is made first, then released if nothing reached her phone (an error, or every send failing), so
  the next run tries again. At most 8 reminders go out per run (the Worker's free plan allows 50 requests per run,
  shared with expiry); the rest go 5 minutes later. Claiming first also makes an already-sent reminder cost one
  request per run instead of two. Tests: retry next run, cap per run. Mutations M5, M8, M9.
- Fixed (should-fix): phones FCM says are gone are counted apart (`gone`) and logged as "no longer registered", not
  as "failed after retry". Mutation M10.
- Fixed (nit): removed a unit "cancelled" test that passed an empty list (proved nothing); the emulator test covers
  it with a real cancelled booking (M11).
- Recorded (nits) in C-071: moving away and back to the same time doesn't repeat a sent reminder; a phone turned on
  after a reminder went out doesn't get that one.

## Proved
- Seen failing first: the core and cron tests failed before the code existed (missing module, then wrong results);
  the review-fix tests are proved by mutations below.
- Worker unit tests 49/49 (reminders 9/9); web-ui check 430/430 (lint, typecheck, unit); rules tests 129/129 on the
  emulator (reminders: AC-1 exact message once, V-1 cancelled / moved / accepted); build and plan checks pass.
- Mutations, all caught: M1 no "booked too late" skip, M2 still due after the start, M3 once-only key ignores the
  time, M4 no retry, M5 not released when every send failed, M6 no failure log, M7 claim ignored, M8 not released on
  an error, M9 no cap per run, M10 gone counted as failed (Worker unit tests); M11 cancelled bookings read too (2 of
  2 fail), M12 `acceptedAt` ignored (1 of 2 fail) (emulator).
- e2e 157 passed under the full suite. double-booking, hold-slot and reschedule failed under load and passed alone
  (load flakes); owner-sign-in AC-1 [iphone] is the known local WebKit failure (passes in CI).
