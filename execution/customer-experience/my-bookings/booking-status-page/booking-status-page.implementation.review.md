# Implementation review: CX-009 Booking status page
**Status**: Done
**Branch**: story/CX-009-booking-status-page  ·  **Issue**: #56  ·  **PR**: #117

## Plan

### Approach
The page already exists (`web-ui/src/booking/BookingStatus.tsx`, built up by BKG-003/007/008/009/010/011/012/013):
it watches her booking live (`onSnapshot`), shows a heading per status, the details and the actions allowed now
(cancel, change time, accept / no thanks, book again, leave a review). CX-009 completes it to the prototype screen
`#booking-status` (C-038 left these parts to CX-009) rather than writing a second page:

- **Clear status**: a top card with the prototype's status chip (Requested / Suggested / Confirmed / Done /
  Declined / Expired / Cancelled / No-show, same colours as the prototype's `statusChip`), the existing heading and
  "date · time · parlour name".
- **Timeline** (prototype `.timeline`): an ordered list of steps, each *done*, *now* (`aria-current="step"`) or
  still to come — Requested → Waiting for {parlour} (or "{parlour} suggested another time") → Confirmed → Visited.
  A booking that ends early (declined, expired, cancelled, no-show) ends the list with that step as *now*.
- **Actions allowed now**: unchanged rules from the BKG stories, plus the prototype's two buttons:
  **Add to calendar** (only while Confirmed and not started: downloads an `.ics` file made on the phone — free, no
  account) and **Message** (a WhatsApp `wa.me` link to the parlour's number from `settings/parlour.whatsapp`,
  pre-filled with the booking, shown while the booking is open — requested, suggested, confirmed; hidden when the
  number is not set). Decided by market practice as C-047.
- The parlour's name comes from `settings/parlour.name` (public, already seeded as the placeholder "Parlour", C-008).

### Files
| File | Change |
|---|---|
| `web-ui/src/booking/BookingStatus.tsx` | Top status card (chip, heading, date · time · name), timeline, Add to calendar, Message |
| `web-ui/src/booking/statusSteps.ts` (new) | Pure: chip label/tone per status; the timeline steps for a booking |
| `web-ui/src/booking/calendar.ts` (new) | Pure: builds the `.ics` text (IST start/end, escaped text) and the WhatsApp link |
| `web-ui/src/booking/bookingStore.ts` | `ParlourContact.name` |
| `web-ui/src/booking/firebaseBookingStore.ts` | `watchParlour` reads `name` (fallback "the parlour") |
| `web-ui/src/booking/status.test.tsx`, `statusSteps.test.ts`, `calendar.test.ts` | AC-1 screen and unit tests |
| `web-ui/tests/rules/booking-status.test.ts` (new) | AC-1 rules: who can watch the booking and read the parlour's name and number |
| `web-ui/e2e/booking-status.spec.ts` (new) | AC-1 end to end, with evidence screenshots |
| `knowledge/clarification-index.md` | C-047 |

### Data & rules
Reads only: `bookings/{id}` (live, hers — existing rules) and `settings/parlour` (`name`, `whatsapp`, `rules`;
public — existing rule). No writes added, so no new transactions; no rule changes. The rules test pins the access
the page relies on for every identity.

### Tests
| ID | Test file | Title | Asserts | Level |
|---|---|---|---|---|
| AC-1 | `status.test.tsx` | `AC-1: the page updates live with a clear status, the details and the actions allowed now` | pushing requested → suggested → confirmed → done changes chip, heading, timeline current step and actions without reload; details stay | screen |
| AC-1 | `status.test.tsx` | `AC-1: a booking that ended shows how it ended and only Book again` | declined/expired/cancelled/no-show chip + timeline end + no cancel/calendar/message | screen |
| AC-1 | `statusSteps.test.ts`, `calendar.test.ts` | `AC-1: …` | step states per status; ICS times in IST, escaping; wa.me link digits and text | unit |
| AC-1 | `tests/rules/booking-status.test.ts` | `AC-1: only she and the owner can watch her booking; everyone can read the parlour's name and number` | every identity | rules |
| AC-1 | `e2e/booking-status.spec.ts` | `AC-1: her status page updates live as the booking changes` | she requests; the server changes status (admin REST) to suggested, confirmed, done; page follows without reload | e2e (Android 360 px, iPhone) |

### States
Loading: existing skeleton. Not found: existing "Booking not found". Error: existing ErrorState with retry. Success:
every status above. Parlour settings failing to load: existing fallback (cut-off 3 h, no number → no Message).

### Risks
- A wrong step marked current → screen test checks `aria-current` per status.
- Calendar time off by the phone's time zone → ICS written with explicit `TZID`-free UTC times computed from IST;
  unit test fixes the expected `DTSTART`.
- Message link leaking personal data → it holds only her booking's date, time and services, sent by her own phone.

### Out of scope
"Get notified" banner (NTF-003/NTF-004 push), booking list (CX-010), Book again with the same services (CX-011),
review (CX-012), owner WhatsApp buttons (NTF WhatsApp fallback).

### Approval
Approved under standing approval D-007 (the person, 2026-12-04, recorded in memory). Plan written 2026-12-18.

## Built
- `BookingStatus.tsx`: a top card with the live status chip (`role="status"`, so a change is announced), the heading
  and "date · time · parlour name"; the timeline (`<ol aria-label="Progress">`, the current step
  `aria-current="step"`); **Add to calendar** (confirmed and not started; a `data:text/calendar` link that
  downloads `parlour-booking.ics`) and **Message** (WhatsApp link, while requested / suggested / confirmed and a
  number is set): full width on phones, side by side from tablet width. Existing headings, details and actions kept.
- `statusSteps.ts` (chip label and tone; timeline steps per status), `calendar.ts` (`.ics` in UTC from India time,
  RFC 5545 escaping and folding; `wa.me` link with her day, time and services).
- `ParlourContact.name` read from `settings/parlour.name` (fallback "the parlour").
- C-047 recorded (market practice).

## Proved
| ID | Test | Result |
|---|---|---|
| AC-1 | screen `status.test.tsx`: `AC-1: the page updates live with a clear status, the details and the actions allowed now` (requested → suggested → confirmed → done pushed live: chip, heading, current step, actions, details; axe clean); `AC-1: a {declined, expired, cancelled, no-show} booking shows how it ended and only Book again`; `AC-1: a confirmed booking that has started offers no calendar; no number means no Message` | pass |
| AC-1 | unit `statusSteps.test.ts` (3), `calendar.test.ts` (4: IST times, escaping, folding, link, no number) | pass |
| AC-1 | rules `tests/rules/booking-status.test.ts`: `AC-1: only she and the owner can watch her booking live; everyone can read the parlour's name and number` (real `onSnapshot` for all six identities) | pass |
| AC-1 | e2e `e2e/booking-status.spec.ts`: `AC-1: her status page updates live as the booking changes` (she requests; the server sets suggested, confirmed, declined; chip, step, actions follow; no reload — a window marker survives; no console errors) | 2/2 (Android 360 px, iPhone) |

**Seen failing first** (before the implementation): screen 5 failed (`Unable to find … role "status" and name "Booking status"`),
unit files failed to import the missing modules, e2e 2/2 failed at `getByRole('status', { name: 'Booking status' })`.
The rules test passed before the change: no rule change is needed (reads only, existing rules), so it pins the
access the page relies on — proved meaningful by mutation instead (below).

**Mutations** (each made a test fail, then restored): confirmed step not current (2 failed); calendar for any
status (5); calendar after the visit started (1); Message for any status (5); chip fixed to "Requested" (5);
calendar in UTC instead of India time (2); no line folding (1); rules — any signed-in user may get any booking
(`guest/otherGuest/otherCustomer: expected denied, was allowed`); `settings/parlour` readable only when signed in
(`signedOut: expected allowed, was denied`).

Commands (in `web-ui/`, run 2026-12-18):
- `npm run check` → ESLint 0 warnings, Prettier clean, tsc ok, `Test Files 36 passed (36)`, `Tests 299 passed (299)`
- `npm run build` → `✓ built`
- rules (emulators) → `Test Files 35 passed (35)`, `Tests 104 passed (104)`
- e2e (emulators): booking-status, confirm, decline, suggest-time, reschedule, cancel, request, mark-done,
  auto-expire → `36 passed (5.5m)`; after the final layout and console-check edits booking-status again `2 passed`.

## Verified
| §9 item | Verdict | Evidence |
|---|---|---|
| AC-1 proved by a named test | ✅ | Tests above; mutations above |
| Matches the prototype screen | ✅ | `screenshots/CX-009-{requested,suggested,confirmed,declined}-{android,iphone}.png` vs `#booking-status`: chip + heading + date card, timeline, Add to calendar / Message, Cancel. Headings keep the BKG wording (C-038); "Get notified" and the review card are other stories (C-047) |
| Loading, empty, error, success states | ✅ | Existing skeleton, "Booking not found", ErrorState with retry (BKG-003 tests in `status.test.tsx`/`booking.test.tsx` pass); every success state screen-tested |
| 360 px Android and iPhone | ✅ | e2e on both projects; screenshots; tablet width `CX-009-confirmed-tablet-*.png` (C-013) |
| No console errors or warnings; no layout shift | ✅ (see note) | e2e asserts no console errors on her page. The only warning, React Router's "No `HydrateFallback`", is logged by the app shell on first load on every page (pre-existing, FND app-shell review) and not by this page. The parlour name appears in the date line once settings load (same line height, no shift) |
| Keyboard, accessible names, visible focus | ✅ | Temporary Playwright check: Tab reaches Add to calendar, Message (named "Message the parlour on WhatsApp"), Change time, Cancel booking, My bookings, each with a 3px solid outline (Chromium). WebKit's default Tab skips links on every page (a Safari setting); buttons reached |
| Reduced motion; contrast AA light and dark | ✅ | Same check: axe-core 4.14.1 `wcag2a`+`wcag2aa` in the real browser, light `[]`, dark `[]`, both phones; `--motion` = `0ms` under reduce; `CX-009-confirmed-dark-*.png` |
| Rules updated in the same PR | ✅ | No rule change needed (reads only); the rules test is in this PR |
| Rules tests for every identity | ✅ | `booking-status.test.ts` covers signed out, guest, other guest, customer, other customer, owner |
| State changes in transactions | ✅ | No new writes; cancel / move / accept keep their BKG transactions |
| Server timestamps | ✅ | No new timestamps; "not started" uses `store.now()` like BKG-012 for display only; the server's rules decide |
| No personal data in public documents | ✅ | Only `settings/parlour` (the parlour's own name and business number, placeholders, C-008) is public; the WhatsApp text is built on her phone |
| Issue READY when started | ✅ | `python tools/run.py check-deps --story CX-009` → `🟢 S4 READY CX-009 booking-status-page` |
| Branch name, cut from latest dev | ✅ | `story/CX-009-booking-status-page` from `origin/dev` da5df3d; dev's later #113 merged in before the PR |
| Plan written and approved before coding | ✅ | `## Plan` above, standing approval D-007 |
| Every AC has a test that failed first | ✅ | "Seen failing first" above (rules test: explained, mutation-proved) |
| `npm run check`, build, rules pass | ✅ | Commands above |
| No changes outside scope | ✅ | `git diff --stat`: page, two new pure modules, store type + Firebase read of `name`, tests, C-047, this review and screenshots; `confirm.test.tsx` gains the new `name` field only |
| Review complete, Status Done | ✅ | This file |
| PR template, `Closes #56`, CI green | ⏳ | Ticked in the PR once green |
| `/review-pr` before merging | ⏳ | Independent review on the PR |

## Deviations
- C-047 (market practice): what CX-009 takes from the prototype screen.

## Stubbed
None. The parlour name and number are the C-008 placeholders in `settings/parlour` until the person gives them.

## Review fixes (PR #117 independent review: 1 must-fix, 3 should-fix, 3 nits)
Each fix has a test that was run and seen failing first:
- **Must-fix: an emoji in a service name crashed her confirmed booking page.** The `.ics` folding cut at 60
  UTF-16 units, which could split an emoji's surrogate pair, so `encodeURIComponent` threw during render
  (`URIError: URI malformed`).
  - Folding now counts UTF-8 octets (75 per line, 74 after the leading space) and cuts only between code points.
  - Tests:
    - `AC-1: an emoji at the fold is never split, so the page can still build the calendar link` (unit)
    - `AC-1: a service name with an emoji does not break her confirmed booking page` (screen; before the fix: "React Router caught … URIError")
    - `AC-1: Telugu or Hindi service names fold within 75 octets per line` (before the fix: `expected 136 to be less than or equal to 75`)
    - The earlier fold test now measures octets.
- **Should-fix: WhatsApp number without the country code.** "90000 00000" and "09000000000" now become
  `wa.me/919000000000`. Before the fix: `expected '/9000000000' to be '/919000000000'`.
- **Should-fix: Add to calendar on real phones.** Playwright cannot prove the calendar import. The button is
  kept, and the real-phone check is recorded in C-047 for the tier release pass, with the fallback (hide it on
  the iPhone if it does nothing there).
- **Should-fix: test gaps.**
  - Message is now asserted in the suggested state.
  - New test: `AC-1: while a move she asked for is pending, the page and calendar keep her confirmed time`. It
    passed on the first run because the behaviour was already right; it stays as a guard.
- **Nit: lowercase fallback name.** Steps now start with a capital ("The parlour suggested another time"). With
  no name set, the date line shows only the date and time, and the store gives `''` instead of "the parlour".
  - Tests: `AC-1: each step starts with a capital letter…` (unit) and `AC-1: without a parlour name the steps
    still read as sentences and the date line has no gap` (screen). Both failed first.
- **Declined:**
  - Announcing the first status on page load: the live region exists so that changes are announced, and the
    heading already gives the status when the page opens.
  - `LOCATION` in the `.ics`: there is no address yet (open question 7), recorded in C-047.
