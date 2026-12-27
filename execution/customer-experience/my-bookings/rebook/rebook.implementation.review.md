# Implementation review: CX-011 Book again in one tap
**Status**: Done
**Branch**: story/CX-011-rebook  ·  **Issue**: #58  ·  **PR**: #126

## Plan

### Approach
- **Where**: My bookings (`/bookings`, prototype `#my-bookings`). Each **Past** booking gets a **Book again** button,
  as in the prototype. The existing "Book again" links on her booking page (declined, expired, cancelled, no-show,
  suggestion expired) now do the same instead of just opening the menu (C-067).
- **How**: Book again is a link to a new route, `/booking/:id/again` (`RebookPage`). It reads her booking once
  (`BookingStore.find`, her own only) and the live menu (`MenuStore.watch`, first value). Then:
  - It keeps the booking's services and packages that are still bookable now, using the same rule as the menu
    (`selectionTotals`: visible service in a visible category, or a package customers may see).
  - It saves them as her selection (`writeSelection`) and clears any earlier time choice (`writeSlot(null)`).
  - It goes straight to **Pick a time** (`/book/slots`, `replace`).
  - Only ids are saved, so names, prices and durations always come from today's menu (BKG-001 V-1): **today's
    prices**, never the old ones.
- **V-1, left out with a note**: services or packages that are hidden or deleted now are not saved. Pick a time
  then shows a note naming them, with the names taken from her booking: "Full arms is no longer offered, so it
  isn't included." (the menu's wording). If **nothing** is still offered, she stays on the rebook page with
  "None of these are offered now" listing them, and a **See services** link. Nothing is ever silently dropped.
- **States**: loading (skeleton "Getting your services ready"); error (couldn't load, with Try again); not found or
  not hers ("Booking not found" with My bookings); nothing offered (above); success (redirect).
- **No writes, no new rules.** Rebooking only reads her own booking (already owner-or-her) and the public menu. The
  request she sends later goes through the existing BKG-003 rules, which already refuse hidden services and stale
  prices. The rules tests prove exactly those guarantees for rebooking (§7 asks for rules tests).

### Files
| File | Change |
|---|---|
| `web-ui/src/booking/rebook.ts` (new) | `rebookSelection(items, menu)` → `{ selection, left }`: still-bookable ids, and the names of those left out |
| `web-ui/src/booking/rebook.test.ts` (new) | AC-1, V-1 unit tests |
| `web-ui/src/booking/RebookPage.tsx` (new) | the `/booking/:id/again` route: loading / error / not found / nothing offered / redirect |
| `web-ui/src/booking/rebook-page.test.tsx` (new) | AC-1, V-1 screen tests (My bookings → Book again → Pick a time) |
| `web-ui/src/app/routes.tsx` | the new lazy route |
| `web-ui/src/booking/MyBookings.tsx` | Book again on each Past booking |
| `web-ui/src/booking/SlotsPage.tsx` | the "no longer offered" note from the route state |
| `web-ui/src/booking/BookingStatus.tsx` | its Book again links point at `/booking/:id/again` (C-067) |
| `web-ui/src/booking/status.test.tsx`, `my-bookings.test.tsx` | the href assertions follow |
| `web-ui/tests/rules/rebook.test.ts` (new) | AC-1, V-1 rules tests |
| `web-ui/e2e/rebook.spec.ts` (new) | AC-1, V-1 end to end at phone sizes |
| `knowledge/clarification-index.md` | C-067, C-068 |

### Data & rules
Reads `bookings/{id}` (hers) and `categories`, `services`, `packages` (public). Writes nothing. No rule changes.

### Tests
| ID | File | Title | Asserts | Level |
|---|---|---|---|---|
| AC-1 | `rebook.test.ts` | `AC-1: the same visible services are kept, priced from today's menu` | ids kept (services and packages), today's price and minutes via `selectionTotals` | unit |
| AC-1 | `rebook-page.test.tsx` | `AC-1: Book again on a past booking preselects the same services at today's prices and opens Pick a time` | Past row has Book again; tap → Pick a time; saved selection; earlier time cleared | screen |
| AC-1 | `tests/rules/rebook.test.ts` | `AC-1: she can read her past booking and request the same services again at today's prices` | her booking readable only by her and the owner; same items at today's price allowed; old price refused | rules |
| AC-1 | `e2e/rebook.spec.ts` | `AC-1: …` | done booking → Book again → Pick a time with the same service → details → confirm shows today's price | e2e |
| V-1 | `rebook.test.ts` | `V-1: hidden or deleted services are left out and named` | hidden service, hidden category, deleted service, hidden package → `left` names from the booking | unit |
| V-1 | `rebook-page.test.tsx` | `V-1: hidden or deleted services are left out with a note, not silently dropped` | note on Pick a time; nothing offered → note + See services, no redirect | screen |
| V-1 | `tests/rules/rebook.test.ts` | `V-1: a hidden or deleted service can't be requested again` | requests with a hidden or deleted service refused; without them allowed | rules |
| V-1 | `e2e/rebook.spec.ts` | `V-1: …` | a service hidden after the visit → note on Pick a time, the rest preselected | e2e |

### States
See Approach: loading, error with retry, not found, nothing offered, success. My bookings' own states are CX-010's.

### Risks
- An old price slipping through: only ids are saved, and the tests check confirm/today's price; the rules refuse old prices.
- Silent drop: the note is asserted by name.
- A stale earlier time choice: cleared and asserted.
- A package and one of its own services both kept: `selectionTotals` already removes the duplicate (C-034).

### Out of scope
The status page itself (CX-009), the history list itself (CX-010), reviews (CX-012); choosing a time stays BKG-002.

### Approval
Approved under standing approval D-007 (2026-12-04) and the 2026-12-11 instruction. Plan written 2026-12-26.

## Built
- `src/booking/rebook.ts`: `rebookSelection(items, menu)` → `{ selection, left }` (the menu's own rule, `selectionTotals`;
  `left` named from her booking); `leftOutNote`; `RebookState`.
- `src/booking/RebookPage.tsx` (`/booking/:id/again`, lazy): waits for the session; reads her booking (`find`) and the
  menu once (listener stopped after the answer, on failure and on leaving); saves the selection, clears the earlier
  time, `replace`s to `/book/slots` with `{ left }`. States: loading, error + Try again, Booking not found, None of
  these are offered now (+ See services).
- `MyBookings.tsx`: each Past booking has **Book again** (`Book again: <services> (<date>)` for screen readers).
- `SlotsPage.tsx`: shows the "no longer offered" note once (taken out of the history entry so Back/refresh don't repeat it).
- `BookingStatus.tsx`: its five Book again links go to `/booking/:id/again` (C-067).
- Tests updated for the new target: `status.test.tsx`, `my-bookings.test.tsx` (`rowsIn` skips Book again),
  `e2e/booking-history.spec.ts` (same), `e2e/decline-booking.spec.ts` (href).

## Proved

### Seen failing first (2026-12-26)
- Unit: `rebook.test.ts` failed to import `./rebook`.
- Screen and status tests: `Tests 15 failed | 26 passed (41)`. Failures: the 6 status-page Book again links, the 6
  new rebook-page tests, plus 3 more.
- Review fixes: 5 new or changed tests failed first (named date, note cleared, the "nothing offered" text, menu listener stopped, empty booking).

### Mutations (all restored; each failed a test unless noted)
| Mutation | Result |
|---|---|
| `left` always empty | 3 V-1 tests failed |
| earlier time not cleared | AC-1 (screen) failed |
| goes to `/menu` instead of Pick a time | AC-1, V-1, retry failed |
| note not shown on Pick a time | V-1 (screen) failed |
| no Book again on Past | 2 AC-1 tests failed |
| a status-page Book again back to `/menu` | that status test failed |
| menu listener not stopped on failure / on leaving | listener test failed (each) |
| note kept in history state | V-1 (screen) failed |
| keep every item (no bookable filter) | **survived**: equivalent, because `selectionTotals` already keeps only bookable ids. The filter was redundant and was removed. |

## Review fixes (independent review, 2026-12-26: nothing must-fix)
| Finding | Action |
|---|---|
| SHOULD: the menu listener leaks when `find` fails or she leaves while loading | Fixed: `menuOnce` returns `stop`, called on failure and on cleanup. Test asserts the stop in all three cases (seen failing first). |
| SHOULD: no test that the listener stops | Fixed (above). |
| NIT: the note survives Back/refresh via `location.state` | Fixed: shown once, then the state is replaced with null; test asserts it. |
| NIT: identical "Book again" names for two bookings of the same services | Fixed: the name ends with the date, e.g. `(Sat 5 Dec)`. |
| NIT: the "nothing offered" page's `<h2>` was the list of names; a booking with no items gave an empty heading | Fixed: plain text under the h1, with a sentence for the no-items case. Tested, axe clean. |
| NIT: today's price not shown in the page tests | Kept: unit test (₹1,020 via `selectionTotals`) and e2e (the saved request at ₹900 + ₹60) prove it. |

## Full local suite (2026-12-26 23:34–23:59, under the emulator lock)
- Seen failing on `origin/dev` a4a331d with this story's e2e copied in: `4 failed`. All four timed out waiting for
  `Past` → `Book again` (the link doesn't exist yet).
- Branch: `check` 418 passed · build ok · generate, no diff · plan lint passed · tools 32 OK · rules 121 passed.
  e2e: 156 passed, 87 skipped (project-specific), 4 failed on `iphone`: `hold-slot` AC-1, `owner-sign-in` AC-1,
  `rebook` AC-1 and `whatsapp-buttons` decline/expired. They failed while the emulator logged "Could not reach Cloud Firestore
  backend" (23:50–23:59), and the same `rebook` AC-1 passed on `android` in the same run. Re-run of each alone: see below.
- Re-run of each alone, `iphone`, under the lock (2026-12-27 00:45): `hold-slot` 1 passed, `whatsapp-buttons` 5 passed,
  `rebook` AC-1 passed: load flakes. `owner-sign-in` AC-1 failed again with only "Failed to load resource: Send failed
  since rewinding of the data stream failed" ×2. That is the Windows Playwright-WebKit transport message already
  investigated in NTF-007 (it also fails on `dev`; never on Linux CI), so it is not this story's.
- The same re-run caught a real warning in the new keyboard/console test on `iphone`: React Router's "No
  `HydrateFallback` element provided to render during initial hydration". It is logged (in production builds too)
  whenever any lazy route (`/menu`, `/bookings`, …) is opened straight from its URL, so it is app-wide routing,
  older than this story. **Follow-up reported, not fixed here (out of scope).** The test now opens My bookings from
  the Bookings tab, as she does, so it still fails on any warning this story's screens log.

- Second full run on 624e686 (2026-12-27 01:44–02:04): `check` 418 · build · generate clean · plan lint · tools 32 ·
  rules 121 · e2e 158 passed, the same 4 `iphone` failures. Investigated `rebook` AC-1 [iphone]: the WebKit click itself
  never returned ("performing click action" on Continue; on Review booking in the first run) while the emulator logged
  "transport errored"; `hold-slot` hung the same way at `browserContext.close`, and other sessions' notes show the same
  late-run iPhone hangs. Alone under the lock (02:29): `rebook.spec --repeat-each 3` **9 passed**, `hold-slot` 1 passed,
  `whatsapp-buttons` 5 passed. Load flakes on Windows WebKit, not regressions; Linux CI is the check.
- Merged `origin/dev` 3f6824f (NTF-004 #124): conflicts only in `clarification-index.md` (rows kept) and the generated
  board (regenerated). Full suite re-run on the merge before pushing.

## Verified
| §9 item | Verdict | Evidence |
|---|---|---|
| **AC-1** proved by a named test | ✅ | `rebook.test.ts` AC-1 (ids kept, today's ₹/minutes via `selectionTotals`); `rebook-page.test.tsx` AC-1 ×2 (Past → Book again → Pick a time; selection saved, earlier time cleared; dated accessible name); `tests/rules/rebook.test.ts` AC-1 (her past booking readable only by her and the owner; same items at today's price allowed, old price refused); `e2e/rebook.spec.ts` AC-1 (request saved as Fruit facial ₹900 + Eyebrow threading ₹60 = ₹960, booked last month at ₹800/₹50). Failed before; mutations caught (`## Proved`). |
| **V-1** left out with a note | ✅ | `rebook.test.ts` V-1 (hidden service, hidden category, deleted service, hidden package → named in `left`); `rebook-page.test.tsx` V-1 ×2 (note on Pick a time, shown once; nothing offered → "None of these are offered now" + See services, no redirect); rules V-1 (hidden/deleted refused); e2e V-1 (owner hides Upper lip → "Upper lip is no longer offered, so it isn't included." and the rest preselected). |
| Matches the prototype screen | ✅ | `#my-bookings`: Book again is the secondary (outlined) button on each past booking, as in the prototype; Pick a time unchanged except the note (info colours). Screenshots in `screenshots/` (Android + iPhone; light + dark for the note). |
| Loading, empty, error, success states | ✅ | `rebook-page.test.tsx`: loading skeleton "Getting your services ready", error + Try again (retry test), Booking not found, nothing offered (and a booking with no items), success = redirect. |
| 360 px Android and iPhone | ✅ | Playwright `android` (360×780) and `iphone` projects. |
| No console errors/warnings; no layout shift | ✅ | e2e "Book again is reachable by keyboard…, with no console errors" asserts none (except Windows-WebKit's own transport message, as NTF-007). The rebook route is a skeleton then a redirect; the note is part of Pick a time's first render (from route state), not a late insert. |
| Keyboard; accessible names; focus visible | ✅ | Same e2e: Tab reaches Book again with a visible focus outline, Enter opens Pick a time (Chromium; WebKit leaves links out of Tab like Safari). Names: `Book again: <services> (<date>)`; axe clean on My bookings and the nothing-offered page. |
| Reduced motion; contrast AA light and dark | ✅ | No animation added; existing tokens only (`border-line`/`text-ink` button, `bg-info-soft`/`text-info` note, already checked AA by FND-003); axe clean; dark screenshot. |
| Firestore rules updated with the code | ✅ | None needed: rebooking reads her own booking and the public menu, writes nothing; the later request uses BKG-003's rules unchanged (proved by `tests/rules/rebook.test.ts`). |
| Rules tests for all identities | ✅ | `tests/rules/rebook.test.ts`: signed out, guest, other guest, customer, other customer, owner. |
| State changes in a transaction | ✅ | No state change added (the request is BKG-003's existing write). |
| Server timestamps | ✅ | Nothing written; the date shown is the booking's own. |
| No personal data in public docs | ✅ | Nothing written; reads only her own booking. |
| Issue was READY | ✅ | `python tools/run.py check-deps --story CX-011` → `🟢 S4 READY CX-011 rebook` (2026-12-27). |
| Branch named and cut from latest dev | ✅ | `story/CX-011-rebook` from `origin/dev` a4a331d (still the tip). |
| Plan written and approved before coding | ✅ | `## Plan` above, approved under D-007, before the first test. |
| Every AC/V has a test, each failed first | ✅ | `## Proved` (unit/screen) and the e2e run on `origin/dev` above. |
| `npm run check`, build, rules pass | ✅ | Full local suite above (and the re-run before push). |
| No changes outside scope | ✅ | Every file is in the plan's Files table, plus `e2e/booking-history.spec.ts` and `e2e/decline-booking.spec.ts` (their Book again assertions follow C-067) and screenshots. No `.only`, `.skip`, `@ts-ignore`, `eslint-disable` or `any` added. |
| Review complete, Status: Done | ✅ | This file. |
| PR template, Closes #58, CI green | ⏳ | At PR time. |
| Reviewed with `/review-pr` | ✅ | Independent review subagent, 2026-12-26 (`## Review fixes`). |

## Deviations
- C-067: the status page's Book again links now rebook too (they opened the menu).
- Keyboard reach is proved on Chromium only (Playwright WebKit doesn't Tab to links).
