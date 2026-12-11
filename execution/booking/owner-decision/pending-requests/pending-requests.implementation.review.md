# Implementation review: BKG-006 See pending requests
**Status**: Done
**Branch**: story/BKG-006-pending-requests  ·  **Issue**: #33  ·  **PR**: #104

## Plan

### Approach
- **Screen** `/owner/requests` (prototype `#owner-requests`): a live list of bookings with status `requested`,
  oldest first (`createdAt`). Each card: the customer's name (from `customers/{uid}`, C-017), the services, the
  day, time and length, the total, and "Auto-declines in 2 hr 15 min" (`createdAt + expiryHours`, C-031/C-037).
  Empty: "All caught up — No requests waiting." Loading skeleton; error with Try again.
- **Live (AC-2)**: one Firestore listener on `bookings where status == 'requested'` (sorted on the phone, so no
  composite index is needed) plus one listener per customer shown; a new request appears without a refresh.
- **Leaves within a minute (V-1)**: cancelled requests leave at once (their status changes, BKG-012); expired
  ones are hidden by the screen as soon as `createdAt + expiryHours` passes (re-checked every 30 seconds), even
  before the expiry job (BKG-011) marks them.
- **Length check (C-039)**: each request's length is compared with the current menu (packages recomputed from
  their services); a mismatch shows "Length differs from the menu (now 1 hr 15 min)" so she can check it.
- Confirm, decline and suggest buttons are BKG-007/008/009: not shown yet.

### Data & rules
Reads only: `bookings` (owner may list), `customers/{uid}` (owner may get), menu. No rules change; rules tests
confirm the owner's query works and customers' does not.

### Tests
| ID | Test | Level |
|---|---|---|
| AC-1 | `AC-1: each request shows the customer's name, services, date, time and how long until it expires, oldest first` | unit + rules + e2e |
| AC-2 | `AC-2: a new request appears in the list without a refresh` | unit + e2e |
| V-1 | `V-1: requests that have expired or been cancelled leave the list within one minute` | unit + e2e |

### Out of scope
Answering requests (BKG-007/008/009), the expiry job (BKG-011), the Requests tab count badge (owner layout,
later), notifications (NTF).

### Approval
Approved under the standing approval of 2026-12-04 (D-007) and the 2026-12-11 instruction. Plan written 2026-12-12.

## Built
- `src/owner/requests/OwnerRequests.tsx` (route `/owner/requests`, owner chunk): heading Requests; one card per
  waiting request, oldest first — name, "Wed 16 Dec · 4:00 PM · 1 hr 15 min", services and total, "Auto-declines
  in 2 hr 20 min if not answered", and "Length differs from the menu (now …)" when it does (C-039); "All caught
  up" when empty; skeleton; error with Try again. Re-checks every 30 s, so expired requests leave within a minute.
- `requestStore.ts` (`PendingRequest`, `menuMinutes`, `expiresAt`) and `firebaseRequestStore.ts` (live query
  `status == 'requested'`, sorted on the phone so no index is needed; a live listener per customer name; menu).
- `src/app/shell.test.tsx` now opens Calendar (Requests loads Firebase).

## Proved
| ID | Test | Result |
|---|---|---|
| AC-1 | screen `src/owner/requests/requests.test.tsx`, rules `tests/rules/pending-requests.test.ts` (owner's query and customer names allowed; visitors, guests and customers refused), e2e `e2e/pending-requests.spec.ts` — "AC-1: each request shows the customer's name, services, date, time and how long until it expires, oldest first" | pass |
| AC-2 | screen and e2e "AC-2: a new request appears in the list without a refresh" | pass |
| V-1 | screen (fake clock) and e2e "V-1: requests that have expired or been cancelled leave the list within one minute" (one expiring 20 s after opening, one cancelled while open) | pass |

Tests failed before the implementation (module missing). **Mutations** (each failed a test): newest first;
expired not hidden; re-check every 10 minutes; length check off.

## Verified
| Item | Evidence |
|---|---|
| ui: prototype `#owner-requests` | `screenshots/` two requests, Android and iPhone; the prototype's Confirm / Decline / Suggest buttons come with BKG-007/008/009 |
| ui: states / a11y | loading, empty ("All caught up"), error + retry, list; each card an article named by customer and time; axe on the page |
| data | reads only; no rules change; rules test for every identity on the owner's query |
| process: checks | `npm run check` 233 tests; build ok (owner `pages` chunk); `npm run test:rules` 81 tests; requests e2e 6/6 on both phones |

## Deviations
- Locally, `owner-sign-in.spec.ts` "stays signed in after reloading" failed on iPhone (WebKit network message
  "Send failed since rewinding of the data stream failed") both with and without this change; CI is the judge.

## Review fixes (PR #104 review: nothing must-fix)
- A request with an item no longer on the menu is flagged ("An item is no longer on the menu: check the length
  before answering"), so C-039's check can't be bypassed by deleting the package.
- The list waits for every customer name before showing (no "Customer" flash); a name that can't be read falls
  back to "Customer" without holding the list back.
- Name listeners stop when a customer has no request left on the list (no pile-up on an all-day open screen).
- `firebaseRequestStore.test.ts` (Firestore mocked) proves the mapping, the name wait, the fallback and the stop.
  Mutations (name wait removed, listeners never stopped) each failed it. 237 unit tests; requests e2e 6/6.
