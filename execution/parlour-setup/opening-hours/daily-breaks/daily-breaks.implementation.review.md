# Implementation review: SET-007 Set breaks
**Status**: Done
**Branch**: story/SET-007-daily-breaks  ·  **Issue**: #23  ·  **PR**: #93

## Plan

### Approach
- **Screen**: on Owner → Settings → Hours & days off (prototype `#owner-hours`, "Break" card under the week):
  a **Break** card showing "13:30–14:30" or "No break", **Edit** opens an inline editor: a "Daily break"
  switch and Starts / Ends time fields (end after start). The break is the same every open day (prototype
  shows one daily break). Sent without waiting for the server; a refusal is reported; focus returns to Edit.
- **Data**: `settings/parlour.breaks` = list of `{ start, end }` "HH:MM" (architecture.md; sample data
  already has this shape). The screen writes `[]` or one break; the rules accept at most one (SET-007 review).
- **Slots (AC-1, V-1)**: `startTimes(date, hours, step, minutes, breaks = [])` in `src/booking/slots.ts` drops
  every start whose service `[t, t + minutes)` overlaps any break `[start, end)`. A service may end exactly
  when the break starts and start exactly when it ends. BKG-002 must pass the breaks (C-026).
- **Rules**: an update that touches `breaks` must leave a list of at most one `{ start, end }` "HH:MM" with
  start before end; other settings changes are not re-checked; owner only.

### Files
| File | Change |
|---|---|
| `firestore.rules` | `validBreak`, `breaksOk()` on settings/parlour create/update |
| `web-ui/src/booking/slots.ts` | `Break` type; `startTimes` skips starts overlapping a break |
| `web-ui/src/owner/hours/hoursStore.ts`, `firebaseHoursStore.ts` | `watchBreaks`, `saveBreaks` |
| `web-ui/src/owner/hours/OwnerHours.tsx` | Break card + editor |
| tests | `slots.test.ts`, `hours.test.tsx`, `tests/rules/breaks.test.ts`, `e2e/breaks.spec.ts` |

### Tests
| ID | Test | Level |
|---|---|---|
| AC-1 | `AC-1: a break from 14:00 to 15:00 → no booking can overlap that hour` | unit (slots + screen) + rules + e2e |
| V-1 | `V-1: a 60-minute service starting 13:30 is not offered, because it would overlap the break` | unit (slots) + rules + e2e (data read by a customer gives no 13:30) |

### States
Loading and load-error are the page's (shared with the week); field errors on Starts/Ends; status message on
save; alert on refusal.

### Risks
Off-by-one at the break edges (tests for ending at 14:00 and starting at 15:00); malformed saved breaks
(read side drops them; rules refuse writing them).

### Out of scope
Blocked dates (SET-008); different breaks per weekday (not asked); the time-picking screen (BKG-002).

### Approval
Approved under the standing approval of 2026-12-04 (D-007).

## Built
- Hours & days off (`src/owner/hours/OwnerHours.tsx`): a **Daily break** card under the week ("13:30–14:30" /
  "No break", "The same every open day. No bookings overlap it."); Edit → "Daily break" switch (focused),
  Starts / Ends time fields with their own errors, Save / Cancel; focus returns to Edit; status
  "Break: 14:00–15:00." / "No break."; a refusal shows "Couldn't save the break. Try again.".
- `hoursStore.ts` / `firebaseHoursStore.ts`: `watchBreaks` (malformed breaks dropped), `saveBreaks` (writes the
  `breaks` field only, creating settings/parlour if missing).
- `src/booking/slots.ts`: `Break` type; `startTimes(…, breaks)` drops any start whose service overlaps a break;
  ending exactly at the break's start or starting at its end is allowed.
- Rules: an update touching `breaks` must leave a list of at most one `{ start, end }` "HH:MM", start before end.

## Proved
| ID | Test | Result |
|---|---|---|
| AC-1 | unit `src/booking/slots.test.ts` "AC-1: a break from 14:00 to 15:00 → no booking can overlap that hour" (+ malformed breaks ignored, including a long service spanning a back-to-front or zero-length break); unit `src/owner/hours/hours.test.tsx` (same title: break set to 14:00–15:00 and turned off; end-before-start refused; refusal; a day's refusal survives a break save); rules `tests/rules/breaks.test.ts` (owner saves, signed-out reader gets it; signed out, guest, customer, other customer refused; "AC-1: only one well-formed break …"); e2e `e2e/breaks.spec.ts` "AC-1: …" (set in the app, read signed out, slots computed from it) | pass |
| V-1 | unit "V-1: a 60-minute service starting 13:30 is not offered, because it would overlap the break"; e2e "V-1: …" (break set in the app; 13:30 not offered from the customer-readable data). At rules level V-1 is covered by the AC-1 shape test: the rules only store the break, the slot maths is `startTimes`. | pass |

Tests failed before the implementation (unit: 5 failed; rules V-1 failed on the old rules — the rules AC-1 test
already passed, as the owner could write any new field before). **Mutations** (each failed a test): break edge
`<=`; overlap checks only the start; `every` instead of `some`; UI without the end-after-start check; turning
the break off still saves one; dropping `start < end` in `startTimes`; break save clearing the day's alert;
rules without start < end, with a limit of 2, without `hasOnly`, without `breaksOk()`.

## Verified
| Item | Evidence |
|---|---|
| ui: prototype `#owner-hours` ("Break" card) | `screenshots/` break card + edit with error, light/dark, Android/iPhone |
| ui: states / a11y | page skeleton and load error (shared); field errors; status; refusal alert; axe on the page with the break saved |
| ui: keyboard / focus | switch focused on Edit; focus back on Edit after Save and Cancel (unit) |
| data | rules tests for every identity; no personal data; single-field write needs no transaction |
| process: checks | `npm run check` 141 tests, lint/format/typecheck clean; build ok; `npm run test:rules` 57 tests; breaks + hours e2e pass on android and iphone |

## Deviations
- **C-026** (extends): BKG-002 must pass `settings/parlour.breaks` to `startTimes()`. One daily break for every
  open day (story and prototype show one).

## Review fixes
Independent review of PR #93:
1. `startTimes` again ignores back-to-front and zero-length breaks (I had wrongly called dropping that check an
   equivalent mutant: a long service spanning such a break was removed). Tests added.
2. E2E split into `AC-1:` and `V-1:` tests; the rules test title no longer claims V-1.
3. The break has its own refusal alert, so saving it no longer wipes a day's unread refusal. Test added.
4. Rules limited to one break (no unapproved widening).
5. Review file corrected (PR number, mutations).
