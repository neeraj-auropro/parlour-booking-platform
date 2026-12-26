# Implementation review: CX-010 Booking history
**Status**: Done
**Branch**: story/CX-010-booking-history  ·  **Issue**: #57  ·  **PR**: #120

## Plan

### Approach
`/bookings` is still a placeholder. It becomes the prototype's `#my-bookings` screen: a live list of her own
bookings (guest or Google session on this phone), in two sections:
- **Upcoming**: requested, suggested and confirmed bookings whose time has not started, soonest first.
- **Past**: everything else (done, no-show, declined, expired, cancelled, or an open booking whose time has
  passed), most recent first.

Each row is a card linking to her status page (CX-009): "date · time", the services, and the CX-009 status chip.
Decided by market practice as C-057. The prototype's "Book again" on past rows is CX-011 and is not built here.

### Files
| File | Change |
|---|---|
| `web-ui/src/booking/history.ts` (new) | Pure: split her bookings into upcoming / past and sort them (India time) |
| `web-ui/src/booking/historyStore.ts` (new) | `HistoryStore` interface + context (tests inject a memory store) |
| `web-ui/src/booking/firebaseHistoryStore.ts` (new) | `onSnapshot(query(bookings, where('customerId','==',uid)))` |
| `web-ui/src/booking/MyBookings.tsx` (new) | The screen: loading, empty, error (retry), list |
| `web-ui/src/booking/firebaseBookingStore.ts` | Export the existing snapshot parser for reuse |
| `web-ui/src/booking/statusSteps.ts` | Unchanged (chip reused) |
| `web-ui/src/app/routes.tsx` | `/bookings` → `MyBookings` (lazy) instead of the placeholder |
| tests: `history.test.ts`, `my-bookings.test.tsx`, `tests/rules/booking-history.test.ts`, `e2e/booking-history.spec.ts` | AC-1 |
| `knowledge/clarification-index.md` | C-057 |

### Data & rules
Read only: `bookings` where `customerId == her uid`, live (the ACC-007 list rule already allows exactly that query
and refuses others). No writes, no rule change, no index (one equality filter; sorted on the phone). The session
comes from `useSessionUid` (NTF-001), so no owner-role lookup.

### Tests
| ID | Test file | Title | Asserts | Level |
|---|---|---|---|---|
| AC-1 | `history.test.ts` | `AC-1: upcoming bookings come first, soonest first; past ones after, most recent first` | grouping by status and India time; order | unit |
| AC-1 | `my-bookings.test.tsx` | `AC-1: upcoming bookings are listed first, then past ones` | two labelled sections, order, links to `/booking/{id}`, chip; live change moves a row | screen |
| AC-1 | `my-bookings.test.tsx` | loading / empty / error (retry) / no session | states | screen |
| AC-1 | `tests/rules/booking-history.test.ts` | `AC-1: she can watch her own bookings list, and nobody else's` | live query for every identity | rules |
| AC-1 | `e2e/booking-history.spec.ts` | `AC-1: My bookings lists her upcoming bookings first, then past ones` | real session + seeded bookings incl. another customer's | e2e (both phones) |

### States
Loading: skeleton. No session or no bookings: "No bookings yet" / "Your upcoming and past visits appear here." /
**Book a visit** (prototype). Error: ErrorState with retry. A section with no rows is left out.

### Risks
- Wrong grouping at the boundary (a confirmed booking that just started): unit test with a fixed clock.
- Another customer's bookings leaking: rules test + e2e seeds one and asserts it is absent.

### Out of scope
Book again (CX-011), reviews (CX-012), owner's customer history (ADM), paging (her list is small; recorded in C-057).

### Approval
Approved under standing approval D-007 (the person, 2026-12-04, recorded in memory). Plan written 2026-12-19.

## Built
- `MyBookings.tsx` (route `/bookings`, its own lazy chunk) replaces the placeholder. It shows "My bookings", then
  the **Upcoming** and **Past** sections (each a labelled `<section>` with an `<h2>`). Each row is a card linking
  to `/booking/{id}` with "date · time", the services and the CX-009 chip. States: skeleton, "No bookings yet"
  with **Book a visit**, and ErrorState with retry. It re-checks every minute, so a booking whose time starts
  moves to Past.
- `history.ts` (`splitHistory`, India time), `historyStore.ts` (interface and context) and
  `firebaseHistoryStore.ts` (live `customerId == uid` query; reuses the booking parser, now exported as
  `readBooking`).
- `CHIP_TONE` moved from `BookingStatus.tsx` to `statusSteps.ts`, so both pages share it.
- C-057 recorded (market practice).

## Proved
| ID | Test | Result |
|---|---|---|
| AC-1 | unit `history.test.ts`: `AC-1: upcoming bookings come first, soonest first; past ones after, most recent first`, `AC-1: the boundary is India time…`, `AC-1: no bookings, two empty lists` | pass |
| AC-1 | screen `my-bookings.test.tsx`: `AC-1: upcoming bookings are listed first, then past ones` (section order, row order, links, chip, axe clean; a live change moves a row), past only, loading → empty, no session (nothing read), error → retry | pass |
| AC-1 | rules `tests/rules/booking-history.test.ts`: `AC-1: she can watch her own bookings list, and nobody else's` (live query, every identity; she gets exactly her own) | pass |
| AC-1 | e2e `e2e/booking-history.spec.ts`: `AC-1: My bookings lists her upcoming bookings first, then past ones` (a real guest session plus seeded upcoming, past and another customer's booking) | 2/2 (Android 360 px, iPhone) |

**Seen failing first**:
- Unit and screen: the files failed to import the missing modules.
- E2E 2/2: `getByRole('region', { name: 'Upcoming' })` not found on the placeholder.
- Rules: the test passed before the change. No rule change is needed (the ACC-007 list rule already allows exactly
  this query), so it pins the access the page relies on.

While writing the screen test, I found a race in the test itself: data was pushed before the page subscribed. The
fake store now refuses a push before the subscription, and the tests wait for it.

**Mutations** (each made a test fail, then restored):
- status ignored (2 failed)
- past sorted oldest first (2)
- UTC instead of India time (2)
- Past listed before Upcoming (1)

Commands (in `web-ui/`, 2026-12-21, HEAD 82ebe22 after merging dev #119; lock held for the whole suite):
- `npm run check`, `npm run build`, `test-tools`, `generate` (no diff) and plan lint: all PASS
- rules: `Test Files 37 passed (37)`, `Tests 115 passed (115)`
- e2e: `128 passed`, 6 failed (all iPhone, in specs this story does not touch). Each was re-run alone under the lock:
  - google-sign-in, hide-service, packages: pass alone (load flakes).
  - owner-sign-in: the known Windows-WebKit "Send failed since rewinding of the data stream failed" failure.
  - profile: fails about 1 in 5 locally after `page.reload()`. The trace shows the same Windows-WebKit transport
    error. It passes in CI (Linux).
  - booking-history: passes on both phones.

## Verified
| §9 item | Verdict | Evidence |
|---|---|---|
| AC-1 proved by a named test | ✅ | Tests and mutations above |
| Matches the prototype screen | ✅ | `screenshots/CX-010-list-{android,iphone}.png` vs `#my-bookings`: title, UPCOMING / PAST labels, cards with date · time, services, chip. No "Book again" (CX-011) |
| Loading, empty, error, success | ✅ | Screen tests: skeleton, "No bookings yet" + Book a visit, ErrorState + retry, list |
| 360 px Android and iPhone | ✅ | e2e on both projects; screenshots |
| No console errors; no layout shift | ✅ (see note) | Temporary Playwright check: no console errors on Android. On iPhone the only errors are the known Windows-WebKit network message. The skeleton is replaced by the list in the same column |
| Keyboard, names, focus | ✅ | Same check (Android): Tab reaches each booking card and the tab bar, with a 3px solid outline. Each card's name is its date, services and status. WebKit skips links by default (Safari setting) |
| Reduced motion; AA contrast light and dark | ✅ | axe-core 4.14.1 `wcag2a`+`wcag2aa` in the real browser: light `[]`, dark `[]` on both phones; `--motion` 0ms; `CX-010-list-dark-*.png` |
| Rules in the same PR | ✅ | No rule change needed (read only; ACC-007 list rule) |
| Rules tests for every identity | ✅ | `booking-history.test.ts`: signed out, guest, other guest, customer, other customer, owner |
| Transactions | ✅ | No writes |
| Server timestamps | ✅ | No writes; the phone clock only decides which section a row sits in (display) |
| No personal data in public documents | ✅ | Only her own bookings, behind the rules |
| READY when started | ✅ | `check-deps --story CX-010` → `🟢 S4 READY CX-010 booking-history` |
| Branch name, cut from latest dev | ✅ | `story/CX-010-booking-history` from origin/dev; #119 merged in |
| Plan approved before coding | ✅ | D-007 |
| Every AC test failed first | ✅ | "Seen failing first" above |
| check, build, rules pass | ✅ | Commands above |
| No scope beyond the story | ✅ | Page, its store and logic, route, shared chip colours moved (no behaviour change), parser exported, tests, C-057 |
| Review complete, Status Done | ✅ | This file |
| PR template, Closes, CI green | ⏳ | In the PR |
| `/review-pr` before merging | ⏳ | Independent review on the PR |

## Deviations
- C-057 (market practice).

## Stubbed
None.

## Review fixes (independent review: nothing must-fix, 2 should-fix, 3 nits)
- **Should-fix: an error stuck after a switch of account.** If the first session's list failed and she then
  signed in as someone else, the page kept saying "Couldn't load". The error is now tied to the session and the
  attempt (like `useBell`).
  - Test: `AC-1: an error from the first session's list does not stick after she signs in as someone else`.
    It failed before the fix (timed out on "Couldn't load").
- **Should-fix: test gaps.** Both of these tests passed on the first run because the behaviour was already
  right. Mutations show they guard it:
  - `AC-1: when someone else signs in on this phone, the first list never shows for her`. Mutation: rows not tied
    to the session → 1 failed.
  - `AC-1: a booking whose time starts while the page is open moves to Past within a minute`. Mutation: re-check
    every 10 minutes → 1 failed.
- **Should-fix: the India-time test could not catch a local-time parse.** Added
  `AC-1: just after midnight in India is still the evening before in UTC; India time decides`, where the two
  calendar days differ.
- **Nit: a booking with no date or time made the Past order undefined.** It now sorts last.
  - Test: `AC-1: a booking with a missing date or time is listed last in Past, never in Upcoming` (failed first:
    `['broken','newer','old']`). Mutation → 1 failed.
- **Nit: no session.** C-057 now records the empty page with no session and the display-only use of the phone's
  clock.
- **Kept:** `h2` section labels instead of the prototype's `<p class="eyebrow">`, which is better for screen
  readers and looks the same.

## CI fix (PR #120, App checks red on 2026-12-21)
- **Cause:** `shell.test.tsx` "customer layout has the prototype tab bar…" timed out in CI. It opened
  `/bookings`, expecting the old placeholder. CI has no Firebase configuration, so creating the real store
  threw `auth/invalid-api-key` during render and the route errored. Locally `.env` hid this; I reproduced it by
  moving `.env` aside.
- **Fix:** if the bookings store cannot start, or its listener throws, My bookings now shows its error state
  instead of crashing the route.
  - Test: `AC-1: if the bookings cannot be read at all (no Firebase), she sees the error state, not a broken page`.
    It failed first with the same route crash.
  - The shell test passes without `.env`; only its comment changed.
- **Solo re-run (2026-12-26):** request-booking on iPhone, 3 times alone under the lock: `12 passed` (a load flake
  on the 21st).
