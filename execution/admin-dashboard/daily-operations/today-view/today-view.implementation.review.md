# Implementation review: ADM-001 Today's appointments
**Status**: Done
**Branch**: story/ADM-001-today-view  ·  **Issue**: #61  ·  **PR**: —

## Plan

Approved under standing approval D-007 (parent session, 2026-12-27).

### Approach
- **`/owner` (the Today tab) replaces its placeholder** with prototype `#owner-today`. Top to bottom:
  - heading "Today · Sun 27 Dec";
  - **pending requests with Confirm and Decline** (AC-1; the prototype only shows a banner linking to Requests, and
    the AC is the contract, see C-076);
  - two stat cards, "Booked today" and "Expected" (₹);
  - **today's confirmed appointments in time order**. Each row shows the time, the customer's name, the services
    and a status chip, and opens `/owner/booking/:id` (BKG-010: Done / No-show there).
- **Pending requests reuse BKG-006/007/008 as they are.** `OwnerRequests` gets an `embedded` mode for Today:
  - an `h2` "Waiting for your answer" instead of the page `h1`;
  - only requests still Requested and not expired;
  - nothing at all when there are none;
  - the same cards, Confirm, Decline (dialog) and Suggest, so there is one tested code path. Confirming moves
    the booking into today's list live.
- **Today's list** comes from a new `TodayStore`: a live query `bookings where date == today(parlour) and status in
  [confirmed, done, no-show]`, with each customer's name from `customers/{uid}` (as `firebaseRequestStore`). It is
  sorted by `start`; done and no-show stay in the list with their chip, so the day reads as it went (C-076).
- **"Expected"** is the sum of `totalPrice` of today's confirmed and done bookings (no-shows excluded).
- **Tablets and laptops (C-013):** a single column up to `max-w-content` (the owner layout already centres it). The
  list rows are links, at least `min-h-tap`.
- The links to Earnings, Customers and Reviews in the prototype are left out: those screens are other stories and
  don't exist yet.

### Files
| File | Change |
|---|---|
| `web-ui/src/owner/today/todayStore.ts` (new) | `TodayAppointment`, `TodayStore`, context, `todayTotals` (pure) |
| `web-ui/src/owner/today/firebaseTodayStore.ts` (new) | live query and customer names |
| `web-ui/src/owner/today/OwnerToday.tsx` (new) | the screen |
| `web-ui/src/owner/today/today.test.tsx` (new) | unit tests (in-memory stores) |
| `web-ui/src/owner/requests/OwnerRequests.tsx` | `embedded` prop |
| `web-ui/src/owner/pages.tsx` | `OwnerToday` from `today/` |
| `web-ui/tests/rules/today.test.ts` (new) | the owner may list today's bookings; a customer may not list others' |
| `web-ui/e2e/owner-today.spec.ts` (new) | AC-1 on both phones against the emulators |
| `knowledge/clarification-index.md` | C-076 |

### Data & rules
- Reads `bookings` (owner list; the rules already allow it, `isOwner()`) and `customers/{uid}` (the owner reads
  them already, as in BKG-006).
- No new writes: Confirm and Decline are BKG-007/008's transactions as they are.
- No rule changes expected; the rules test proves the access (owner yes; customer, another customer, guest and signed
  out no).

### Tests
| ID | File | Title | Asserts | Level |
|---|---|---|---|---|
| AC-1 | `today.test.tsx` | `AC-1: pending requests at the top with Confirm and Decline, then today's confirmed appointments in time order` | order of sections; buttons per request; rows sorted 11:00 → 15:00 → 17:00 although given out of order; stats | unit |
| AC-1 | `today.test.tsx` | `AC-1: confirming a request from Today …` | Confirm calls the store and the toast shows | unit |
| AC-1 | `tests/rules/today.test.ts` | `AC-1: the owner lists today's bookings …` | owner allowed; others refused | rules (emulator) |
| AC-1 | `e2e/owner-today.spec.ts` | `AC-1: …` | seeded request and confirmed bookings on `testDay()`; the screen shows them in order | e2e, both phones |

### States
- **Loading:** skeleton labelled "Loading today".
- **Empty:** "No bookings today – Enjoy a quiet day. New requests will appear here." (prototype copy).
- **Error:** "Couldn't load today. Check your connection." with Try again.
- **Success:** as above. The requests section has its own states (BKG-006).

### Risks
- **Timezone:** "today" must be the parlour date (`parlourDate`), not UTC. A test at 00:30 IST covers it.
- **Status filter:** a declined, cancelled or expired booking must not show. The test seeds each.
- **Query cost and indexes:** the list is one equality query (`date == today`), with statuses checked on the phone,
  so no composite index is needed.

### Out of scope
- Week calendar: ADM-002.
- Earnings, customers and reviews screens: their own stories.
- The same empty-cache offline problem as #134: a follow-up fix after the remaining stories (parent session's
  decision).

## Built (so far)

- `owner/today/todayStore.ts`, `firebaseTodayStore.ts` and `OwnerToday.tsx` as planned. `/owner` now shows it
  (`pages.tsx`).
- `OwnerRequests` has an `embedded` mode: an `h2` in a labelled section; only waiting requests; nothing when none
  wait. The Requests screen is unchanged; `requests.test.tsx` passes.
- `src/test/ownerToday.tsx` (`QuietOwnerToday`): an empty day and no requests, for the tests that only pass through
  `/owner`: `owner.test.tsx`, `signout.test.tsx` and `shell.test.tsx`. Their "Today" heading checks now match
  "Today · …".
- C-076 recorded in `knowledge/clarification-index.md`.
- Tests first:
  - `today.test.tsx` failed (module missing) before the code; its 8 tests pass now.
  - The whole web-ui unit suite passed 466/466 twice; lint and typecheck are clean.

## Independent review (2026-12-27, evening) and fixes

A review subagent read the story, prototype and diff. Fixed:
- **Flaky AC-1 unit test:** it now waits for the request card, not just the section.
- **Requests section on Today:** it no longer shows a heading and skeleton that then vanish. Nothing shows while
  requests load, or when none wait. The note after an answer fades after 5 s, and the dialogs stay open if their
  request leaves the list.
- **Reschedule requests:** they wait for her answer too. Today shows a banner linking to Requests (prototype
  banner, C-076).
- **Customer names:** rows appear only once the names are known (no blank name, then a shift). Name watches for
  bookings that left the day are released. A booking without a customer reads "Customer".
- **Midnight:** a failed day's error doesn't carry over to the next day. The date is also re-checked when the app
  comes back to the front. There is a midnight test (old watch stopped, new day watched).
- **Status filter:** it is now a pure `onToday`, with a unit test. The e2e test also seeds cancelled, expired,
  suggested and requested-today bookings and checks they stay off the list.
- **Prototype:** the stat cards stay at 0 / ₹0 on an empty day. A refresh error keeps the last list ("Couldn't
  refresh. Showing the last saved list.").
- **Accessibility:** a visually hidden h2 "Today's appointments" labels the list. The stats are a `dl`.
- **Tests:** the test helper's stores are built once. The loading-state test is renamed. The confirm test asserts
  the note.
- **Evidence:** a loading screenshot (best effort, by holding Firestore's listen channel). The error state is shown
  by unit tests: Firestore keeps retrying a dropped connection, so a browser run can't produce it.

Seen failing first: against the previous screen code, 6 of the new unit tests fail (confirm note fades, no section
while loading, reschedule banner, midnight, empty-day stats, last list on error).

## Second independent review (2026-12-28, after merging #144) and fixes

- **Offline (CX-013):** Today ignored #144's rule, so an empty answer from the phone's cache read "No bookings
  today · ₹0". Today now listens with metadata changes, notes the cache per part (the day and each customer's name)
  and gates the answer with `serverGate`. Offline it shows "Couldn't load today. Check your connection." and fills in
  by itself once the server answers. A quiet day the server confirmed stays empty when the signal drops. Three unit
  tests: two failed before the fix; the third (a quiet day stays empty) protects the server-answer rule.
- **`firebaseTodayStore` unit test** (Firestore mocked): the status filter, rows waiting for every name, name
  listeners stopped when their customer leaves the day and on stop, and the cache meta. The cache-meta test failed
  before the fix.
- **Status chips** take their colour (`CHIP_TONE`), as on My bookings.
- Not changed (nits): focus after answering on Today (the Requests screen behaves the same way); the toast timer
  doesn't restart when the same text repeats; the e2e test could flake if a run crosses midnight in India; the
  `visibilitychange` re-check has no test of its own.

## Test runs (2026-12-27, parallel emulator slots, PARLOUR_PORT_BASE=auto → 22700)

- **Rules:** `tests/rules/today.test.ts` passes (rules suite 134/134). Mutation: letting any signed-in user list
  bookings makes it fail.
- **e2e `owner-today.spec.ts`:** passes on Android and iPhone (and at 820×1180). Mutations caught: no sort, declined
  counted as today, requests section removed. Under three suites at once it timed out on WebKit, so it is
  `test.slow()` like the other seeding specs.
- **Evidence:** `screenshots/`: empty and today, light and dark, on both phones, plus tablet and laptop (Android,
  light). The loading screen could not be caught in a browser run (the skeleton is shown by the unit test).
- **Run a4 (commit a289cc7, dev 90e8602):** build, worker 60/60, plan, rules all pass. Touched specs 13/14 (only
  owner-sign-in AC-1 [iphone], the known local-Windows WebKit failure). Unit 478/481: three 5 s timeouts under load
  in owner, blocks and packages tests, which pass alone 34/34. Full e2e 172 passed, 4 failed (all iPhone):
  double-booking, guest-details and pending-requests pass when re-run alone; owner-sign-in AC-1 is the known one.

## After merging CX-007 (#133)

- Today ends with the prototype's **Reviews** link to `/owner/reviews` (C-070 expected it; C-076 updated). Earnings
  and Customers come with their stories. Unit test `links to Reviews …` failed first, then passed.
- Unit tests now find the Today h1 exactly (`/^Today · /`, level 1). `/^Today/` also matched the hidden h2 "Today's
  appointments", so `findByRole` timed out in CI about one run in four.

## Run a6 (2026-12-28, commit 2ec2cfb on dev 239d706, emulator slot 3, ports 22700–22709)

| Step | Result |
|---|---|
| `npm run check` (unit, lint, format, typecheck) | 561/561 |
| build | OK |
| worker | 60/60 |
| plan: generate (no diff), lint-plan, test-tools | OK |
| rules (`npm run test:rules`) | 137/137 |
| e2e both phones | 183 passed, 7 failed. All 7 are in specs this story doesn't touch, and all pass when re-run alone (double-booking, hide-service, hold-slot, home-speed, packages ×2), except owner-sign-in AC-1 [iphone], the known local-Windows WebKit failure. `owner-today` passes on both phones. |

After merging dev 1c53316 (#145, plan only, no app code): generate made no diff, lint-plan and test-tools pass, and
`npm run check` passed 560/561. The one failure was the slots-page CX-013 timer test (untouched); it passed alone
(14/14).

## Verified

| Item | Evidence |
|---|---|
| AC-1 | `today.test.tsx` AC-1 (sections in order, Confirm and Decline, time order, stats, axe; confirming from Today); `tests/rules/today.test.ts` AC-1 (owner allowed, five roles refused); `e2e/owner-today.spec.ts` AC-1 on both phones and at 820×1180. Mutations caught 4/4. |
| ui: prototype `#owner-today` | `screenshots/`: heading, stat cards, list rows with chips; requests on Today per C-076 |
| ui: states | loading skeleton, empty, error with Try again, last list kept on a failed refresh, offline (CX-013): unit tests; empty and success screenshots |
| ui: 360 px Android + iPhone, light + dark | e2e on both projects; screenshots for each phone and theme; tablet and laptop (C-013) |
| ui: console, layout shift | rows wait for every name; the requests section shows nothing while loading |
| ui: keyboard, names, contrast | axe in the AC-1 unit test; rows are links with names; visually hidden h2 labels the list; stats are a `dl`; token colours |
| data | no rules change (owner list on `bookings`, owner get on `customers`); rules test for all roles; no new writes (Confirm and Decline are BKG-007/008's transactions) |
| process | READY at start; branch from dev 8b758ca; plan approved (D-007); tests seen failing first; run a6 above |

## Final state

Pushed as `story/ADM-001-today-view`, PR into dev (`Closes #61`).
