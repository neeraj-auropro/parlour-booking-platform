# Implementation review: SET-006 Weekly hours
**Status**: Done
**Branch**: story/SET-006-weekly-hours  ·  **Issue**: #22  ·  **PR**: #92

## Plan

### Approach
- Settings hub: **Hours & days off** → `/owner/settings/hours` (prototype `#owner-hours`): one card per day
  (Mon…Sun) showing "10:00–20:00" or "Closed", **Edit** opens an inline editor: an "Open on Monday" switch and
  Opens / Closes time fields. Saves `settings/parlour.hours.<day>` = `{ open, close }` or `null` (closed).
  Sent without waiting for the server; a refusal is reported.
- **Slots (AC-1)**: the time-picking screen is BKG-002. A shared, pure `src/booking/slots.ts` computes the
  start times for a parlour date: none on a closed day, every slot step from opening until the service no
  longer fits before closing. BKG-002 must use it (C-026). Breaks are SET-007, blocked dates SET-008.
- **Timezone (V-1)**: dates and times are the parlour's (Asia/Kolkata, fixed +05:30 — India has no daylight saving; `settings.timezone` is not read yet). `parlourDate()`
  turns an instant into the parlour's calendar date with `Intl` (`timeZone`), and `slotInstant()` turns a
  parlour date + "HH:MM" into the real instant (+05:30) — never the phone's timezone. Tests run the same
  cases under several `TZ` settings of the test process.
- **Rules**: an update that touches `hours` must leave all seven days `null` or `{ open, close }` with
  "HH:MM" times and open before close.

### Tests
| ID | Test | Level |
|---|---|---|
| AC-1 | `AC-1: Tuesday 10:00–20:00 and Monday closed → no slots on Mondays or outside those hours on Tuesdays` | unit (slots + screen) + rules + e2e |
| V-1 | `V-1: times are the parlour's (Asia/Kolkata), never the phone's timezone` | unit |

### Approval
Approved under the standing approval of 2026-12-04 (D-007).

## Built
- Settings hub: **Hours & days off** → `/owner/settings/hours` (`src/owner/hours/OwnerHours.tsx`): a card per
  day ("10:00–20:00" / "Closed"), Edit → "Open on DAY" switch, Opens/Closes time fields, Save/Cancel; saved
  without waiting for the server; a refusal is reported; status "Tuesday: 10:00–20:00.".
- `hoursStore.ts` / `firebaseHoursStore.ts` (writes `hours.<day>` only).
- `src/booking/slots.ts`: `startTimes`, `parlourDate`, `slotInstant`, `dayOf` — parlour time (Asia/Kolkata).
- Rules: an update that touches `hours` must leave seven days of `null` or `{ open, close }` "HH:MM" with open
  before close; other settings changes are not blocked; delete stays owner-only.

## Proved
| ID | Test | Result |
|---|---|---|
| AC-1 | unit `src/booking/slots.test.ts` "AC-1: Tuesday 10:00–20:00 and Monday closed → no slots on Mondays or outside those hours on Tuesdays" (+ service longer than the day); unit `src/owner/hours/hours.test.tsx` (same title: Monday closed, Tuesday 10:00–20:00 saved; close-before-open refused; refusal message); rules `tests/rules/hours.test.ts` (owner saves, a signed-out reader gets it; malformed hours refused); e2e `e2e/hours.spec.ts` (set in the app, read by a signed-out query) | pass |
| V-1 | unit "V-1: times are the parlour's (Asia/Kolkata), never the phone's timezone" run under Asia/Kolkata, America/New_York, Pacific/Kiritimati and UTC | pass |

Tests failed before the implementation. **Mutations** (each failed a test): date from the phone's timezone;
service may run past closing; closed day with slots; +05:30 ignored; UI without the order check; rules
without open < close; rules without the time format.

## Verified
| Item | Evidence |
|---|---|
| ui: prototype `#owner-hours` | `screenshots/` week + edit with error, light/dark, Android/iPhone |
| ui: states / a11y | skeleton; load error; field error; status; refusal; axe on the page |
| data | rules tests; ACC-006 test seeds a full week now |
| process: checks | `npm run check` 133 tests; `npm run test:rules` 54 tests; hours e2e + evidence pass |

## Deviations
- **C-026**: "no slots are offered" is proved through `startTimes()`; the time-picking screen (BKG-002) must use
  it (with breaks SET-007 and blocked dates SET-008 applied on top).
- The prototype's "Break" and "Block dates" rows on this screen belong to SET-007/SET-008.

## Review fixes (PR #92)
| Finding | Fix | Proof |
|---|---|---|
| Must: owner locked out when saved hours are missing/broken (single-day write refused; all days "Closed"; every save fails) | every save writes the whole week (`saveWeek`, `setDoc … mergeFields: ['hours']`), which repairs bad data and creates a missing settings doc; reading drops malformed days | unit asserts a full seven-day week is saved; rules "AC-1: with no hours saved yet (fresh database), the owner can save a full week; a single day alone is refused"; mutation (one day only) fails |
| Should: focus lost on Edit / Save / Cancel | Edit focuses the "Open on DAY" switch; Save/Cancel return focus to that day's Edit button | unit "AC-1: a bad opening time is reported on Opens; Edit moves focus in and Save returns it…" |
| Should: bad opening time reported under Closes | separate Opens / Closes errors | same unit test |
| Should: `startTimes` trusted its inputs | no slots unless step and minutes are positive whole numbers and times are HH:MM | unit "AC-1: nonsense inputs give no slots rather than wrong ones"; mutation fails |
| Should: V-1 has no e2e (story §7) | **deviation**: V-1 is proved by unit tests under four process timezones (the reviewer confirmed `vi.stubEnv('TZ')` changes `Date` here); a browser-timezone e2e follows with BKG-002, where slots are shown | — |
| Notes | plan text corrected (fixed +05:30); e2e resets the week at its end | — |

Re-run: `npm run check` 135 tests; `npm run test:rules` 55 tests; hours e2e 2/2.
