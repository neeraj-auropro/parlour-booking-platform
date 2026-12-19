# Implementation review: CX-010 Booking history
**Status**: In progress
**Branch**: story/CX-010-booking-history  ·  **Issue**: #57  ·  **PR**: —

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
