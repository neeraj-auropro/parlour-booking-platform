# Implementation review: ADM-002 Week calendar
**Status**: Done
**Branch**: story/ADM-002-calendar-view  ·  **Issue**: #62  ·  **PR**: #151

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
- **Which bookings (C-088, market practice):** as Today (C-076), confirmed, done and no-show, plus **requested**
  ones with their "Requested" chip: salon calendars show pending bookings as tentative, so she can plan around them.
  Suggested, declined, expired and cancelled ones don't show.
- **Pure helper** `owner/calendar/week.ts`: `weekOf(date)` (Monday–Sunday dates) and
  `calendarDays(week, bookings, blocks, hours)` (what each day card shows). Unit tested on its own.
- **Data:** a new `CalendarStore.watch(from, to)`: one range query `bookings where date >= from and date <= to`
  (single field, no composite index), statuses checked on the phone, names from `customers/{uid}`, as Today.
  Blocks come from `firebaseBlockStore().watch` and hours from `firebaseHoursStore().watch`, as they are.
- **Offline (CX-013):** the same `serverGate` rule as Today: an empty week from the cache is not an answer.
- **The Day / Week toggle** in the prototype: Day is the Today tab (ADM-001), so the screen is the week only (C-088).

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
| `knowledge/clarification-index.md` | C-088 |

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

## Built (so far)

- `owner/calendar/week.ts` (`weekOf`, `calendarDays`, `onCalendar`), `calendarStore.ts`, `firebaseCalendarStore.ts`
  (one range query on `date`, names as Today) and `OwnerCalendar.tsx`, as planned. `/owner/calendar` shows it.
- The shell test now opens the Settings hub, because the calendar loads data.
- C-088 recorded in `knowledge/clarification-index.md`.

Tests first:
- `week.test.ts` failed (module missing) and `calendar.test.tsx` failed against the placeholder (2/2). Both pass
  now (3/3 and 2/2). The whole unit suite passed 584/584 (the pre-push hook ran it).
- `tests/rules/calendar.test.ts` AC-1 passes (with today.test.ts: 2/2). Mutation: `allow list: if signedIn()` makes
  it fail.
- `e2e/owner-calendar.spec.ts` AC-1 passes on Android and iPhone. Mutation: letting declined bookings onto the
  calendar makes it fail (Android run).

Second window (2026-12-28, 15:33–16:20), merged dev 7bcaf0b:
- **Offline (CX-013):** four screen tests (offline error until the server answers; online 10 s wait; a
  server-confirmed empty week stays empty; a failed week doesn't mark the next one). The last failed first and
  found a real bug (one `failed` flag for every week); fixed by keying the failure to its week.
- **Store:** `firebaseCalendarStore.test.ts` (Firestore mocked): one range query on `date`, status filter, names,
  name watches stopped, cache meta. Written after the store, so proven by mutations: `<=` to `<` (3 fail), dropping
  `parts.forget` (caught after tightening the test), dropping `WITH_METADATA` (1 fails).
- **Independent review** (subagent): nothing must-fix. Should-fix items, each fixed tests first (seen failing):
  - hours: a failure was swallowed, all-null hours (nothing saved, empty cache) marked every day "Weekly off", and
    "Weekly off" popped in after the week showed. Now all-null hours mark no weekly off, the week waits for hours,
    and an hours failure shows the error;
  - blocks skipped the CX-013 rule: an empty cached answer now waits for the server, as Days off does;
  - two blocks with the same hours on one day shared an id (duplicate keys): each keeps its own;
  - nit taken: the heading names both months when the week crosses one ("Calendar · December – January");
  - nit covered: a closure over several days, across the end of the week, has a unit test (passes as built).
  - Not changed: "Today" staying stale past midnight with the screen open (Today's screen behaves the same);
    rules for `blocks` and `settings/parlour` are covered by the SET-008 and SET-006 rules tests.
- Calendar tests 20/20, shell test 7/7; lint and typecheck clean.

Third window (2026-12-28, 19:15 onwards): dev had not moved (7bcaf0b). Evidence spec block added; slot-2 run a8:
- **Touched spec** `owner-calendar.spec.ts`: 2 passed (both phones). **Evidence**: 4 passed, 10 screenshots.
- **Full suite** (`PARLOUR_PORT_BASE=auto`, ports 22700–): `npm run check` exit 0 (unit 609/609, lint, typecheck,
  format); build exit 0; worker 60/60; plan (generate no diff, lint-plan, test-tools) exit 0; rules 144/144.
- **e2e**: 196 passed, 6 failed, all on iPhone and all in specs this story does not touch (double-booking,
  hide-service, owner-sign-in, packages ×2, profile). Re-run alone: double-booking 2/2, hide-service 2/2,
  packages 4/4, profile 4/4; owner-sign-in AC-1 on iPhone is the known local Windows WebKit failure (data-stream
  rewind), as on dev.
- The loading screenshot is best effort and was not caught this run (the week arrived too fast); the loading
  skeleton is proven by the unit tests.

Merged dev b8405da (#142 ADM-003). It had recorded its own decision as C-086 first, so this story's decision is
renumbered **C-088** (claimed in the shared claims file).

Full suite on the merged result (run a9, slot-2, `PARLOUR_PORT_BASE=auto`): check exit 0 (unit **617/617**), build,
worker 60/60, plan exit 0, rules **145/145**; e2e 201 passed, 3 failed, all iPhone and untouched: hide-service
(alone 2/2), pending-requests (alone 6/6), owner-sign-in AC-1 (the known local Windows WebKit failure).

Merged dev d2fb1fd (#149 ADM-005); only the generated board conflicted (regenerated). Full suite (run a10, slot-2):
build, worker 60/60, plan, rules **148/148** exit 0; `npm run check` had one timeout in the untouched
`slots-page.test.tsx` (CX-013 10 s test) under load, then passed in full when re-run: unit **634/634**, exit 0.
e2e 207 passed, 5 failed, all untouched: home-speed (Android; alone 1/1), double-booking (alone 2/2), hide-service
(alone 2/2), pending-requests (alone 6/6), owner-sign-in AC-1 on iPhone (the known local Windows WebKit failure).

## Verified

| Item | Evidence |
|---|---|
| AC-1 | `week.test.ts` AC-1 (day contents; status filter) and review tests; `calendar.test.tsx` AC-1 (seven day regions, order and chips, declined left out, Weekly off, holiday, block link to Days off, No bookings, axe, tapping opens the booking) and week navigation; `tests/rules/calendar.test.ts` AC-1 (owner lists a week, five roles refused); `e2e/owner-calendar.spec.ts` AC-1 on both phones. Mutations caught: rules `allow list: if signedIn()`; declined on the calendar (e2e); store `<=`→`<`, `parts.forget`, `WITH_METADATA`. |
| ui: prototype `#owner-calendar` | `screenshots/`: heading with month(s), week buttons, one card per day with closed chip, blocked time and booking rows with chips; Day toggle left to Today (C-088) |
| ui: states | loading skeleton, empty week, error with Try again (bookings, blocks or hours failing), offline (CX-013) for bookings and blocks, a failed week never marks another: unit tests; empty and success screenshots |
| ui: 360 px Android + iPhone, light + dark | e2e on both projects; screenshots for each phone and theme; tablet 820×1180 and laptop 1280×800 (C-013) |
| ui: console, layout shift | rows wait for every name; the week waits for bookings, blocks and hours, so nothing pops in; each block keeps its own key |
| ui: keyboard, names, contrast | axe in the AC-1 unit test; every row and block is a link with its text as name; each day is a region named by its h2; buttons are `Button`; token colours, reduced motion in evidence |
| data | no rules change: owner list on `bookings` (range on `date`, no composite index), owner get on `customers`, `blocks` and `settings/parlour` (SET-008, SET-006 rules tests); rules test for all roles; read only, so no transactions or timestamps; no personal data made public |
| process | READY at start; branch from dev 9131b56, dev 7bcaf0b merged; plan approved (D-007); tests seen failing first (store test proven by mutations); independent review, fixes tests first; run a8 above |

## Final state

Pushed as `story/ADM-002-calendar-view`, PR #151 into dev (`Closes #62`).
