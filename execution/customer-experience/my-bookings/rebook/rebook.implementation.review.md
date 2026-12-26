# Implementation review: CX-011 Book again in one tap
**Status**: In progress
**Branch**: story/CX-011-rebook  ·  **Issue**: #58  ·  **PR**: —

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
