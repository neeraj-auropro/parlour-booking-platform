# Implementation review: ADM-002 Week calendar
**Status**: In progress
**Branch**: story/ADM-002-calendar-view  ·  **Issue**: #62  ·  **PR**: —

## Plan

Approved under standing approval D-007 (parent session, 2026-12-28).

### Approach
- **`/owner/calendar`** (the Calendar tab) replaces its placeholder with prototype `#owner-calendar`: heading
  "Calendar · December", then one card per day, Monday to Sunday, for the parlour week (Asia/Kolkata) that holds
  today. "Previous week" and "Next week" move by seven days; "This week" comes back.
- **Each day card** (AC-1):
  - the date ("Mon 28 Dec"), "Today" marked;
  - closed all day: "Weekly off" (SET-006 hours) or the whole-day block's reason (SET-008);
  - time blocks: "Blocked 14:00–16:00 · reason", a link to Days off (`/owner/blocks`);
  - the day's bookings in time order (time, customer name, services, status chip), each a link to
    `/owner/booking/:id`;
  - nothing booked: "No bookings".
- **Which bookings (C-086, market practice):** as Today (C-076), confirmed, done and no-show, plus **requested**
  ones with their "Requested" chip: salon calendars show pending bookings as tentative, so she can plan around them.
  Suggested, declined, expired and cancelled ones don't show.
- **Pure helper** `owner/calendar/week.ts`: `weekOf(date)` (Monday–Sunday dates) and
  `calendarDays(week, bookings, blocks, hours)` (what each day card shows). Unit tested on its own.
- **Data:** a new `CalendarStore.watch(from, to)`: one range query `bookings where date >= from and date <= to`
  (single field, no composite index), statuses checked on the phone, names from `customers/{uid}`, as Today.
  Blocks come from `firebaseBlockStore().watch` and hours from `firebaseHoursStore().watch`, as they are.
- **Offline (CX-013):** the same `serverGate` rule as Today: an empty week from the cache is not an answer.
- **The Day / Week toggle** in the prototype: Day is the Today tab (ADM-001), so the screen is the week only (C-086).

### Files
| File | Change |
|---|---|
| `web-ui/src/owner/calendar/week.ts` (new) | `weekOf`, `calendarDays` (pure) |
| `web-ui/src/owner/calendar/week.test.ts` (new) | unit tests for the helper |
| `web-ui/src/owner/calendar/calendarStore.ts` (new) | `CalendarStore`, context |
| `web-ui/src/owner/calendar/firebaseCalendarStore.ts` (new) | range query and names |
| `web-ui/src/owner/calendar/OwnerCalendar.tsx` (new) | the screen |
| `web-ui/src/owner/calendar/calendar.test.tsx` (new) | screen tests (in-memory stores) |
| `web-ui/src/owner/pages.tsx` | `OwnerCalendar` from `calendar/` |
| `web-ui/tests/rules/calendar.test.ts` (new) | the owner may list a week's bookings; others may not |
| `web-ui/e2e/owner-calendar.spec.ts` (new) | AC-1 on both phones |
| `knowledge/clarification-index.md` | C-086 |

### Data & rules
- Reads `bookings` (owner list), `customers/{uid}`, `blocks`, `settings` hours: all already allowed for the owner.
- No writes and no rule changes expected; the rules test proves the range listen.

### Tests
| ID | File | Title | Asserts | Level |
|---|---|---|---|---|
| AC-1 | `week.test.ts` | `AC-1: each day of the week gets its bookings and blocked times` | Monday start; bookings on the right day in time order; whole-day and time blocks; weekly off; statuses filtered | unit |
| AC-1 | `calendar.test.tsx` | `AC-1: each day shows its bookings and blocked times, and tapping one opens it` | seven day cards; a booking links to `/owner/booking/:id`; a block links to `/owner/blocks`; axe | unit |
| AC-1 | `tests/rules/calendar.test.ts` | `AC-1: only the owner can watch a week of bookings` | owner allowed; five roles refused | rules |
| AC-1 | `e2e/owner-calendar.spec.ts` | `AC-1: …` | seeded week; tapping a booking opens it | e2e, both phones |

### States
- Loading: skeleton "Loading the week". Empty week: each day says "No bookings". Error: "Couldn't load the week.
  Check your connection." with Try again; a failed refresh keeps the last week.

### Risks
- **Timezone:** the week is the parlour's (`parlourDate`); a test at 00:30 IST on a Monday covers it.
- **Status filter:** declined, cancelled, expired and suggested bookings seeded in tests must stay off.

### Out of scope
- Day view: the Today tab (ADM-001).
- Editing bookings or blocks from the calendar: the booking screen (BKG-010) and Days off (SET-008) do that.

## Where I stopped (2026-12-28, 05:30, end of the work window)

See the commit log on the branch and the PR. Next: finish the screen and store, rules and e2e tests, evidence, full
suite, then mark the PR ready.
