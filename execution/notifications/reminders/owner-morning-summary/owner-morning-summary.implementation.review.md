# Implementation review: NTF-006 Morning summary
**Status**: Done
**Branch**: story/NTF-006-owner-morning-summary  ·  **Issue**: #46  ·  **PR**: —

## Plan

### Approach
- **The Worker's cron sends it.** The 5-minute cron (BKG-011, NTF-005) also runs `sendMorningSummary`. From 08:00
  parlour time (Asia/Kolkata, the Worker's own clock) it pushes the owner one summary for today through NTF-004's
  sender (FCM; a fake in tests) to her phones (`pushTokens/owner`, as her booking pushes).
- **Only on an open day (AC-1, C-073)**: today must have opening hours (SET-006) and no whole-day block (SET-008),
  read the same way the booking screens read them (`readSettings`, `dayClosure`). A weekly day off or a holiday
  sends nothing.
- **What (AC-1, C-073)**: title "Good morning: your day at the parlour"; body "3 bookings today · 2 requests waiting
  for your answer" (singular and zero worded naturally). Today's bookings = Confirmed bookings dated today; pending
  requests = every booking still Requested, any day, since each needs her answer. Tapping opens her Today screen
  (`/owner`).
- **When, late runs (C-073)**: due from 08:00 until 12:00. A late or failed run still sends it during the morning;
  after noon a "morning" summary is stale, so none is sent.
- **Once a day (idempotent)**: the Worker first creates `pushSent/summary_{date}` only if it does not exist
  (Firestore precondition, as NTF-004/005); every later run that day stops after that one request. If nothing
  reached her phone (an error, or every send failing) the record is released so the next run tries again. A gone
  phone is not retried.
- **Failures** are logged with the date and counts only, never a token.
- `plain`/`fromRest` (REST values → plain values) move from `home/homeData.ts` to `shared/restValues.ts` (re-exported),
  so the Worker can read `settings/parlour` and `blocks` without the Firebase config.
- Built on NTF-005's commit (both change the Worker's cron and `backend()`); rebased onto `dev` once #130 merges.

### Needs the person
Nothing new. Really sending needs the same accounts as NTF-004 (C-066); tested with fakes and the emulator.

### Files
| File | Change |
|---|---|
| `web-ui/src/shared/morningSummary.ts` (new) | `summaryDue` (pure), `summaryMessage`, `sendMorningSummary`, `restSummaryStore` |
| `web-ui/src/shared/restValues.ts` (new) | `fromRest` (moved; `homeData.ts` re-exports it) |
| `worker/src/index.ts` | `runMorningSummary` in the cron; logging |
| `worker/test/morning-summary.test.ts`, `web-ui/tests/rules/morning-summary.test.ts` (new) | tests below |

### Tests
| ID | Level | Asserts |
|---|---|---|
| AC-1 | Worker unit + emulator | at 08:00 on an open day the owner gets today's Confirmed count and the pending requests count; once a day; not before 08:00 or after noon; nothing on a day off or a blocked day; retry, release and logging |

### Out of scope
Customer reminders (NTF-005), a list of the day's appointments in the push, summary preferences.

### Approval
Approved under the standing approval of 2026-12-04 (D-007). Plan written 2026-12-27.

## Built
- `web-ui/src/shared/morningSummary.ts`: `summaryDue` (pure: 08:00–12:00 parlour time), `isOpenDay` (opening hours
  and no whole-day block, via `readSettings`/`dayClosure`), `summaryMessage` (counts, singular and zero worded),
  `sendMorningSummary` (claims `pushSent/summary_{date}` first, then reads the day, counts and the owner's phones;
  one retry per send; released when nothing was delivered), `restSummaryStore` (status == confirmed AND date ==
  today, and status == requested: equality filters only, names only, so no composite index).
- `web-ui/src/shared/restValues.ts` (`fromRest`) and `web-ui/src/shared/blocksRest.ts` (`readBlock`, `blocksQuery`),
  moved from `home/homeData.ts`, which re-exports them; the home page is unchanged.
- `worker/src/index.ts`: `runMorningSummary` (logs failures and errors with date and counts only) as a third cron job.
- Decision C-073.

## Review fixes (independent review: nothing must-fix)
- Fixed (should-fix): each cron job signed in on its own (three token requests per run, more of the free plan's 50
  requests). The cron now builds one backend for the run: expiry, reminders and the summary share one token. Test:
  one cron run at 08:00 makes one token request. Mutations M13, M14.
- Fixed (nit): the blocks query and block reader were copied from the home page; both now come from
  `shared/blocksRest.ts`.
- Fixed (nit): pinned two edge cases with tests and in C-073: no phone registered (nothing sent, not retried, M15);
  no `settings/parlour` yet (every day closed).

## Proved
- Seen failing first: `worker/test/morning-summary.test.ts` failed before the code existed (module missing); the
  emulator test was written before the store. Review-fix tests are proved by mutations below.
- Full local suite on a57bf2d (dev 79a64b7 + NTF-006), 2026-12-27 11:21–11:42 IST, lock held throughout: web-ui check
  441/441 (lint, typecheck, unit), Worker 60/60 (morning summary 11/11), rules 133/133 on the emulator (morning
  summary 2/2), build and plan checks pass. e2e 163 passed; hide-service, packages and whatsapp-buttons [iphone]
  failed under load and passed alone (load flakes); owner-sign-in AC-1 [iphone] is the known local WebKit failure.
- Mutations, all caught (18): M1 server clock zone, M2 no noon end, M3 day off ignored, M4 whole-day block ignored,
  M5 claim ignored, M6 no retry, M7 not released when every send failed, M8 not released on an error, M9 gone counted
  as failed, M10 always plural, M11 customer phones, M12 error not logged, M13/M14 jobs sign in on their own, M15 no
  phones retried (Worker); M16 requests limited to today, M17 any status counted, M18 blocks ignored (emulator).
