# Implementation review: SET-010 Set booking window
**Status**: Done
**Branch**: story/SET-010-set-booking-window  ·  **Issue**: #26  ·  **PR**: #95

## Plan

### Approach
- **Screen**: Settings → **Booking rules** → `/owner/settings/rules` (prototype `#owner-rules`): cards "Book up to
  — 14 days ahead", "Minimum notice — 2 hours", "Start times every — 15 minutes", each with **Change** opening an
  inline editor (number field; the step is a choice of 5, 10, 15, 20, 30 or 60 minutes). SET-011 and SET-009
  add their cards to this screen later. Sent without waiting for the server; refusal reported; focus returns.
- **Slot step and existing services (C-022)**: changing the step never blocks anything; the screen lists the
  services whose duration is not a multiple of the new step ("Upper lip (15 min) doesn't fit 30-minute steps")
  so she can adjust them in Services. Display only — recorded in C-022, to confirm with the person.
- **Window and notice (AC-1)**: the time-picking screen is BKG-002. A shared pure `withinBookingWindow(date,
  times, now, rules)` in `src/booking/slots.ts` keeps only start times at least `minNoticeHours` after `now`
  and no later than `windowDays × 24 h` after `now` (real instants, parlour time). BKG-002 must apply it on
  top of `startTimes` (C-030); BKG-003's rules must refuse requests outside it using the server's time, never
  the phone's.
- **Data**: `settings/parlour.rules.{ windowDays, minNoticeHours, slotStepMinutes }` (architecture.md; sample
  data already has them). Each save writes the three SET-010 fields together from what is on screen (`setDoc`
  with `mergeFields`): works on a fresh database and repairs a broken saved value; other rules are untouched.
  The editor starts from the value when Change is tapped; a change made on another device at the same moment
  is overwritten (one owner — accepted).
- **Rules**: an update that changes `rules` must leave a map with only the known keys, windowDays int 1–365,
  minNoticeHours int 0–72, slotStepMinutes one of 5/10/15/20/30/60; the SET-011 keys (requestExpiryHours,
  cancelCutoffHours) only need to be whole numbers ≥ 0 until SET-011 sets their limits.

### Tests
| ID | Test | Level |
|---|---|---|
| AC-1 | `AC-1: a window of 30 days and notice of 2 hours → nothing earlier than 2 hours from now or later than 30 days ahead is offered` | unit (window + screen) + rules + e2e |

### States
Loading skeleton; load error + retry; field errors; status on save; refusal alert; defaults shown when nothing
is saved yet (14 days, 2 hours, 15 minutes — the placeholders).

### Out of scope
Request expiry and cancellation cut-off (SET-011); capacity (SET-009); the time-picking screen (BKG-002).

### Approval
Approved under the standing approval of 2026-12-04 (D-007).

## Built
- Settings → **Booking rules** → `/owner/settings/rules` (`src/owner/rules/OwnerRules.tsx`, lazy owner chunk):
  cards "Book up to — 14 days ahead", "Minimum notice — 2 hours" ("No notice needed" at 0), "Start times every
  — 15 minutes"; **Change** → number field (days 1–365, hours 0–72) or a choice of 5/10/15/20/30/60 minutes;
  Save/Cancel; focus returns to Change; status ("Customers can book up to 30 days ahead."); refusal alert.
  Under the step card, services whose duration is not a multiple of the step are listed with a link to
  Services (display only, C-022).
- `rulesStore.ts` / `firebaseRulesStore.ts`: live rules (missing or broken values read as the defaults) and
  services; `save` writes the three fields together with `mergeFields` (other rules untouched; works on a fresh
  database; repairs a broken saved value).
- `src/booking/slots.ts`: `BookingWindow`, `withinBookingWindow(date, times, now, rules)`.
- Rules: an update that changes `rules` must leave only known keys with windowDays 1–365, minNoticeHours 0–72,
  slotStepMinutes in 5/10/15/20/30/60, and the SET-011 keys whole numbers ≥ 0.

## Proved
| ID | Test | Result |
|---|---|---|
| AC-1 | unit `src/booking/slots.test.ts` "AC-1: a window of 30 days and notice of 2 hours → nothing earlier than 2 hours from now or later than 30 days ahead is offered" (+ no notice; phone timezone irrelevant; nonsense rules offer nothing); unit `src/owner/rules/rules.test.tsx` (same title: window 30, notice 0 saved; ranges; step change lists misfits); rules `tests/rules/booking-rules.test.ts` (owner saves, signed-out reader gets it; signed out, guest, customer, other customer refused; bad values refused; fresh database; broken value repaired); e2e `e2e/booking-rules.spec.ts` (set in the app, read signed out, every offered time between now+2 h and now+30 days) | pass |

Tests failed before the implementation (function and modules missing; 2 rules tests failed on the old rules).
**Mutations** (each failed a test): notice edge `>`; window edge `<`; no notice check; no window check; zero-day
window allowed (survived at first → test added); negative notice allowed; UI without the minimum (survived at
first → test added) or maximum; misfit list off; save ignoring the new value; rules with a wider window, without
the notice check, any whole step, without `hasOnly`, without the SET-011 key check, without `rulesOk()`, with
any number. One survivor was equivalent (an invalid `now` already offers nothing), so that check was removed.

## Verified
| Item | Evidence |
|---|---|
| ui: prototype `#owner-rules` | `screenshots/` rules, edit with error, step misfits; light/dark; Android/iPhone |
| ui: states / a11y | skeleton; load error + retry; field errors; status; refusal; axe on the page |
| data | rules tests for every identity; no personal data; one-document write needs no transaction; "now" for customers is the phone's — BKG-003's rules must use the server's time (C-030) |
| process: checks | `npm run check` 164 tests, lint/format/typecheck clean; build ok; `npm run test:rules` 62 tests; booking-rules + services e2e pass on android and iphone |

## Deviations
- **C-030**: "nothing … is offered" is proved through `withinBookingWindow()`; BKG-002 must apply it on top of
  `startTimes`, and BKG-003's rules must refuse requests outside the window using `request.time`.
- **C-022**: changing the step lists services that no longer fit (display only, nothing blocked) — to confirm
  with the person (question 11).

## Review fixes
Independent review of PR #95:
1. C-022 updated: decided for SET-010 (display only), to confirm, with the question for the person.
2. Review file corrected (all three fields are written; PR number).
3. Rules check only the rule keys that change, so a broken value saved elsewhere (e.g. a SET-011 key written as
   text) never blocks saving another rule. Rules test added.
4. One list of slot steps (5/10/15/20/30/60) in the rules (`slotSteps()`, used by `slotStep()` for services),
   the Services screen and this screen; anything else counts as 15 everywhere.
5. Concurrent edits from two devices: documented as accepted (one owner).
6. E2E really changes the notice (3, then back to 2) and always restores the seeded rules after the test.
