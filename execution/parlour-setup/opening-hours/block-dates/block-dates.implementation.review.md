# Implementation review: SET-008 Block holidays and busy days
**Status**: Done
**Branch**: story/SET-008-block-dates  ·  **Issue**: #24  ·  **PR**: #97

## Plan

### Approach
- **Screen**: the Hours screen (prototype `#owner-hours`) gets the prototype's "Block dates (holiday, wedding
  season)" button, which opens a new **Days off** screen (`/owner/settings/days-off`). It lists upcoming blocks
  (dates, whole day or time range, the reason customers see) with a Remove button, and a "Block dates" form:
  From, To, a "Whole day" switch (off → Starts / Ends, one day only) and an optional "Reason customers see"
  (up to 60 characters; empty shows "Closed").
- **AC-2 warning**: before saving, the screen asks the store for confirmed bookings inside the new block. If
  there are any, it shows them (customer, date, time, services) with "Block anyway" and "Go back"; nothing is
  saved until she chooses "Block anyway". If the check cannot run (offline), the block is not saved and she is
  told to try again — a block must never skip the warning.
- **Customers (AC-1)**: the customer date and time screens are BKG-002/CX-003 (not built). A shared pure module
  `src/booking/blocks.ts` gives `dayClosure(date, blocks)` (closed with the reason) and `openTimes(date, times,
  minutes, blocks)` (drops start times overlapping a time-range block). Those stories must use them — C-032.
- **Booking shape** for the warning: `bookings/{id}` with `date` "YYYY-MM-DD", `start` "HH:MM", `minutes`,
  `status` ("confirmed"), `customerId` and a `services` snapshot (`[{ name }]`). BKG-003 must write this shape
  (C-032). The user chose (2026-12-10, "Yes, build it now") to build this story now; the warning is proved with
  seeded bookings.

### Data & rules
- `blocks/{id}`: `{ from, to, start, end, reason }` — dates "YYYY-MM-DD" with from ≤ to; start/end both null
  (whole days) or both "HH:MM" with start < end and from == to; reason a string of 0–60 characters. Readable by
  everyone (public reason only, no personal data); created and deleted by the owner only; no updates (remove
  and add again).
- Reads `bookings` (owner may list) by date range and `customers/{id}` names for the warning.
- The warning check and the save are not one transaction (Firestore web transactions cannot run queries).
  BKG-007 (owner confirms) must refuse confirming inside a block — recorded in C-032.

### Tests
| ID | Test | Level |
|---|---|---|
| AC-1 | `AC-1: a blocked date shows as closed with the reason the owner chose to show` | unit (module + screen) + rules + e2e |
| AC-2 | `AC-2: confirmed bookings inside a new block are shown with a warning before it takes effect` | unit (screen) + rules + e2e |

### States
Skeleton while loading; load error with retry; empty ("No days off planned."); field errors; warning panel;
saved status; refusal alert; "Couldn't check for bookings" alert.

### Out of scope
Customer date/time screens (BKG-002, CX-003); cancelling or messaging the affected customers; editing a block
(remove and add again); confirming bookings (BKG-007).

### Approval
Approved under the standing approval of 2026-12-04 (D-007); the person said "Yes, build it now" on 2026-12-10.

## Built
- Days off screen (`src/owner/blocks/OwnerBlocks.tsx`, route `/owner/settings/days-off`), opened from the Hours
  screen's "Block dates (holiday, wedding season)" link: upcoming blocks with Remove; form From / To / Whole day /
  Starts / Ends / "Reason customers see"; field errors clear on edit; warning panel with "Block anyway" (focused)
  and "Go back"; "Couldn't check for bookings" when the check fails (nothing saved).
- `blockStore.ts` / `firebaseBlockStore.ts`: watch blocks, `bookingsInside` (server read by date range, confirmed
  only, customer names from `customers/{id}`), add, remove.
- `src/booking/blocks.ts`: `dayClosure`, `openTimes`, `bookingsInBlock`, `describeBlock`, `shortDate`.
- Rules: `blocks/{id}` create needs `validBlock` (exact keys, dates, from ≤ to, time range on one day with
  start < end, reason ≤ 60); delete owner-only; no updates.

## Proved
| ID | Test | Result |
|---|---|---|
| AC-1 | unit `src/booking/blocks.test.ts` "AC-1: a blocked date shows as closed with the reason the owner chose to show" (+ start times around a time range, malformed blocks); unit `src/owner/blocks/blocks.test.tsx` (same title: whole days saved and listed with reason; time range; date/time errors); unit `src/owner/hours/hours.test.tsx` "AC-1: the Hours screen opens Days off to block dates"; rules `tests/rules/blocks.test.ts` (everyone reads; only the owner creates/deletes; shape refused otherwise; no edits); e2e `e2e/blocks.spec.ts` AC-1 (blocked in the app; customer-readable data → closed with "Family wedding", no times) | pass |
| AC-2 | unit `src/booking/blocks.test.ts` and `src/owner/blocks/blocks.test.tsx` "AC-2: confirmed bookings inside a new block are shown with a warning before it takes effect" (only confirmed, overlapping; nothing saved until "Block anyway"; Go back keeps the form) + "AC-2: if the bookings cannot be checked, the block is not saved"; rules (owner lists bookings by date and reads the customer; others refused); e2e AC-2 (seeded confirmed booking → warning with "Meena · …, 11:00–12:00 · Gold facial"; no block stored until Block anyway) | pass |

Unit and rules tests failed before the implementation (modules missing; rules accepted a malformed block). The
e2e specs were written against the planned screen and run after it was built; the mutations below cover them.
**Mutations** (each failed a test): overlap edge `<=`; status ignored; no "Closed" fallback; end date ignored;
reversed range accepted (killed after adding the long-service case); warning skipped; past date allowed; range
over days; whole day keeps times; rules: range over days, long reason, reversed dates, edits allowed, extra fields.

## Verified
| Item | Evidence |
|---|---|
| ui: prototype `#owner-hours` "Block dates" | `screenshots/` empty, form error, warning, list; light/dark; Android/iPhone |
| ui: states / a11y | skeleton, load error + retry, empty, field errors, warning, status, refusal; axe on list and warning; focus to "Block anyway" and back to "Block dates" |
| data | rules for every identity; block has no personal fields; warning reads from the server, never the cache |
| process: checks | `npm run check` 181 tests, lint/format/typecheck clean; build ok; `npm run test:rules` 67 tests; blocks + breaks e2e pass on android and iphone |

## Deviations
- **C-032**: customers' closed days and times are proved through `blocks.ts`; BKG-002/CX-003 must use
  `dayClosure` and `openTimes`; BKG-003 must store bookings as `{ customerId, date, start, minutes, status,
  services: [{ name, … }] }` with status "confirmed" once accepted; BKG-007 must refuse confirming inside a block.
- **C-033**: whole-day blocks may span several days (holidays); a time range is one day. Blocks are removed and
  added again rather than edited. To confirm with the person.
- The warning check and the save are separate (a booking confirmed in between is not caught here — C-032 makes
  BKG-007 refuse it).

## Review fixes (PR #97 review)
- **Must-fix: the bookings check could be bypassed.** Editing or cancelling while the check ran could save an
  unchecked or cancelled block. Now every field and Cancel are locked while checking and while the warning is up;
  the checked block travels with the warning and "Block anyway" saves exactly that; a check that returns after the
  form changed, closed or the screen went away is ignored. Tests: "AC-2: while bookings are checked the form is
  locked, and a check that returns after leaving saves nothing" and "AC-2: \"Block anyway\" saves exactly the
  block that was checked".
- A time range's reason now reaches customers: `timeClosures(date, blocks)` gives the closed hours with their reason;
  BKG-002 must show them (C-032 updated).
- A refused save reopens the form filled in ("Couldn't save the block. Check it and save again."); editing clears
  old alerts; focus goes to Save after "Go back" and to the form or "Block dates" after Remove.
- Rules: dates must have a real month (01–12) and day (01–31). Reason hint: "Customers see it, so no names."
- A booking with an unreadable start or length counts as inside the block (warn rather than miss).
- Mutations on the fixes (each failed a test): stale-result guard removed; no lock while checking; Cancel enabled
  while checking; Go-back focus; refused save not reopened. "Clear the warning when the form opens" was redundant
  (every path that closes the form clears it) and was removed.
