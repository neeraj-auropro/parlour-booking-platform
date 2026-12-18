# Implementation review: NTF-001 Notification bell
**Status**: In progress
**Branch**: story/NTF-001-notification-bell  ·  **Issue**: #41  ·  **PR**: —

## Plan

### Approach
- **One notice per booking change, written with the change.** There are no Cloud Functions (Spark), so whoever makes
  a booking change writes the bell item in the **same transaction or batch**: the customer's app for her actions,
  the owner's app for hers, the Worker's expiry job (BKG-011) for expiry. One module,
  `src/notifications/notices.ts`, says for each change who is told and what the item holds; every write path calls
  it (V-1).
- **Who is told** (C-050, market practice + `specs/system.md` notification rules): the *other* party — the person
  who acted sees the result on her own screen at once.

  | Change | Bell |
  |---|---|
  | requested (new request), accepted (she took a suggested time), cancelled, reschedule-asked | owner |
  | confirmed, declined, suggested, expired, done, no-show, reschedule-approved, reschedule-declined | customer |
- **Where**: `notifications/{bell}/items/{bookingId}_{kind}` (architecture data model). The customer's bell is her
  uid; the owner's bell is the fixed id `owner` (a customer's app cannot know the owner's uid, and `users` is
  private). Item = `{ bookingId, kind, date, start, at: server time, read: false }` — no names or numbers (C-017).
  `date`/`start` are the time the item is about (the suggested time for *suggested*, the asked time for the
  reschedule items). A repeated change of the same kind (only possible for reschedule asks/answers) replaces the
  earlier item with a fresh unread one, so a booking never shows twice for the same kind.
- **Bell UI**: a bell button with an unread badge at the top right of every customer screen (once she has a session,
  guest or Google) and every owner screen; it opens **Notifications** (`/notifications`, `/owner/notifications`), a
  list newest first ("Your booking is confirmed", "Sat 13 Dec · 4:30 PM", unread dot); each item opens the booking.
  Realtime listeners (`onSnapshot`), so items and count appear without refreshing (AC-1). The customer bell is a
  lazy chunk, so the customer screens' first paint never waits for Firebase.

### Files
| File | Change |
|---|---|
| `web-ui/src/notifications/notices.ts` (new) | kinds, bell per kind, item id, `writeNotice(tx or batch, …)`, item text |
| `web-ui/src/notifications/bellStore.ts`, `firebaseBellStore.ts` (new) | watch a bell: latest 30 items + unread count |
| `web-ui/src/notifications/Bell.tsx`, `NotificationsPage.tsx` (new) | badge button; list page with loading/empty/error |
| `web-ui/src/app/CustomerLayout.tsx`, `web-ui/src/owner/OwnerLayout.tsx` | top row with the bell |
| `web-ui/src/app/routes.tsx`, `web-ui/src/owner/pages.tsx` | `/notifications`, `/owner/notifications` |
| `web-ui/src/booking/requestBooking.ts`, `firebaseBookingStore.ts` | notice in the request / accept / cancel / reschedule transactions |
| `web-ui/src/owner/requests/firebaseRequestStore.ts`, `owner/booking/firebaseOwnerBookingStore.ts` | notice in confirm / decline / suggest / reschedule answers / done / no-show (done and no-show become transactions that read the booking) |
| `web-ui/src/shared/expireRequests.ts` | the expiry commit also writes the customer's *expired* item |
| `firestore.rules` | `notifications/{bell}/items/{id}` read by that bell's person; written only together with the change it reports |
| tests (below), `knowledge/clarification-index.md` (C-050, C-051) | |

### Data & rules
- **Read**: `notifications/owner/items` — owner only; `notifications/{uid}/items` — that uid only. Get and list.
- **Create/update** (any signed-in writer) only if the item is genuine: id is `{bookingId}_{kind}`; exactly the six
  fields; `at` is the server time; `read` false; the bell is the right one for the kind (`owner`, or the booking's
  `customerId`); `date`/`start` match the booking after the write; and the booking changed **in this same write**:
  the change's own server-time field equals `request.time` (`createdAt`, `confirmedAt`, `declinedAt`,
  `suggestedAt`, `acceptedAt`, `cancelledAt`, `expiredAt`, `doneAt`, `noShowAt`, `reschedule.requestedAt`,
  `rescheduledAt`); for a declined reschedule (no timestamp) the booking had a reschedule before the write and has
  none after, without moving. So nobody can invent, misdirect or duplicate a notice. Delete: never.
- **Transactions**: every notice is written inside the transaction/batch that makes the change (atomic: no change
  without its notice, no notice without its change). Done and No-show move to a transaction that reads the booking
  (for the customer and the time).
- **C-051 (technical)**: the rules guarantee every notice is genuine and at most one per change; that each change
  writes its notice is guaranteed by the single write helper and proved by V-1 tests on every write path. Making the
  booking rules *require* the notice would add a lookup to the request rule, already at the 10-lookup limit for a
  4-item request (C-037).

### Tests (written first, seen failing)
| ID | File | Title starts with | Asserts | Level |
|---|---|---|---|---|
| AC-1 | `tests/rules/notification-bell.test.ts` | `AC-1:` | each bell is readable by its person only (signed out, guests, customers, owner); a notice paired with its change is allowed | rules |
| AC-1 | `src/notifications/bell.test.tsx` | `AC-1:` | badge shows the unread count and updates live; list, empty, loading, error states; item opens the booking | unit |
| AC-1 | `e2e/notification-bell.spec.ts` | `AC-1:` | customer requests → owner's bell shows 1 unread without refresh; owner confirms → customer's bell shows 1 unread; list text | e2e |
| V-1 | `src/notifications/writes.test.ts` | `V-1:` | every write path (request, accept, cancel, reschedule ask; confirm, decline, suggest, approve/decline reschedule, done, no-show) writes exactly one notice, to the right bell, in the same transaction | unit |
| V-1 | `tests/rules/notification-bell.test.ts` | `V-1:` | unpaired, wrong bell, wrong id, wrong time, phone clock, extra fields, delete — denied; one per change | rules |
| V-1 | `tests/rules/auto-expire.test.ts` | `V-1:` | expiry writes exactly one *expired* item to the customer; a second run writes none | emulator |
| V-1 | `e2e/notification-bell.spec.ts` | `V-1:` | after request + confirm, the owner bell has exactly 1 item and the customer bell exactly 1 for that booking | e2e |

### States
Bell: hidden with no session (customer); badge hidden at 0, "9+" above 9. Page: skeleton while loading; "No
notifications yet" empty state; error with Try again; list.

### Risks
- A write path forgetting its notice → V-1 write-path tests per path. A fake notice let in by the rules → V-1 rules
  tests, mutation-checked. Lookup limits per batch → the full request path is exercised in e2e.
- Layout change in the shared layouts (other stories in flight) → a minimal top row only.

### Out of scope
Marking read / clearing the count (NTF-002), push (NTF-003/004), reminders (NTF-005/006), the notification settings
screen (prototype `#notifications`, NTF-003).

### Approval
Approved under the standing approval of 2026-12-04 (D-007, recorded in memory). Plan written 2026-12-18.
