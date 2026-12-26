# Implementation review: NTF-004 Push booking events
**Status**: Done
**Branch**: story/NTF-004-push-booking-events  ·  **Issue**: #44  ·  **PR**: #124

## Plan

### Approach
- **The Worker sends, the app asks.** After a booking change her app (or the owner's) already writes the bell item in
  the same transaction (NTF-001). It then calls the Worker, `POST /api/push { bookingId, kind }`, with its Firebase ID
  token. The Worker decides everything else from Firestore (read as the service account): who is told, the text and
  the link. The caller only says *which change just happened*. Expiry is pushed by the Worker's own cron job, right
  after it expires a request (BKG-011).
- **Who and what (AC-1)**: the same person the bell tells (NTF-001 `bellFor`): new request → owner; confirmed /
  declined / suggested / expired → customer; cancelled → owner. Text: title as in the bell ("Your booking is
  confirmed"), body = the services, date and time ("Fruit facial · Sat 26 Dec · 4:30 PM"); tapping opens
  `/booking/{id}` (customer) or `/owner/booking/{id}` (owner).
- **Guarded (V-1)**: the caller must be signed in, and must be **involved in that booking** — its customer, or the owner
  (`users/{uid}.role`). The matching bell item must exist and be recent (written by that very change, under 10 minutes
  old), so the endpoint can't send arbitrary text, to arbitrary people, or replay old events.
- **Failures (AC-2)**: each send that fails is retried once; a phone that FCM says is gone is not retried. The in-app
  bell item was already written with the change, so it stands whatever happens to the push.
- **No key in the app (V-2)**: only the Worker holds the service account (Worker secret, C-044). A test scans the web
  app's source and built bundle for private keys or the secret's name.
- **Sending and tokens behind interfaces**: `PushSender` (FCM HTTP v1 in the Worker; a fake in tests) and the phone
  tokens in `pushTokens/{bell}` (`{ tokens: { <token>: true } }`).

### Needs the person (stopped, not guessed) — C-066
- **Registering a phone (getting its FCM token)** needs the real Firebase project's web-push (VAPID) key and a service
  worker (CX-013). Not built here; the Worker reads tokens from `pushTokens/{bell}` once something writes them.
- **Really sending** needs the real project + the Worker's service-account secret (C-044) and a deployed Worker
  (Cloudflare account, C-010). Built and tested with fakes and the Firestore emulator.
- **CORS for the browser → Worker call (C-011)** needs the app's real hosting address; the Worker accepts the origin
  from a setting (`ALLOWED_ORIGIN`), and the app calls the Worker only when `VITE_WORKER_URL` is set.

### Files
| File | Change |
|---|---|
| `web-ui/src/shared/pushEvents.ts` (new) | pure + fetch-only core: guard, recipient, message, send with one retry |
| `worker/src/index.ts`, `worker/src/fcm.ts` (new) | `POST /api/push`, CORS, FCM sender, expiry pushes |
| `web-ui/src/notifications/pushClient.ts` (new) + stores | after each change, ask the Worker (fire-and-forget; only if configured) |
| `firestore.rules` | `pushTokens/{bell}` readable/writable by nobody from the app yet (Worker only) |
| tests below | |

### Tests
| ID | Level | Asserts |
|---|---|---|
| AC-1 | Worker unit + emulator | each of the six changes → one push per recipient token, with service, date, time and the link |
| AC-2 | Worker unit + emulator | a failed send is retried once (then given up); the bell item still stands |
| V-1 | Worker unit + emulator | not signed in / another customer / no fresh bell item / unknown kind → refused, nothing sent |
| V-2 | Worker unit | no private key or service-account name in `web-ui/src` or the built bundle |

### Out of scope
Registering phones, the service worker that shows pushes (CX-013), reminders (NTF-005/006).

### Approval
Approved under the standing approval of 2026-12-04 (D-007). Plan written 2026-12-26.

## Built
- `web-ui/src/shared/pushEvents.ts`: `pushEvent` (guard → recipient → message → send with one retry), `pushMessage`,
  `restPushStore` (booking, owner role, bell item, `pushTokens/{bell}` over Firestore REST). Titles and day/time come
  from the bell's `notices.ts`, so push and bell always say the same.
- `web-ui/src/shared/expireRequests.ts`: `firestoreRest().get(path)`.
- `worker/src/index.ts`: `pushDeps` (service account; emulator = store + logged "sends"; else not configured),
  `POST /api/push` (401 / 400 / 403 refused / 503 not configured / 200 `{sent, failed}`), CORS preflight for
  `ALLOWED_ORIGIN` only, expiry pushes after `expireRequests`. `worker/src/fcm.ts`: FCM HTTP v1 sender (404/410 =
  gone). `serviceAccount.ts`: token scopes Firestore + Cloud Messaging.
- `web-ui/src/notifications/pushClient.ts`: `requestPush` (only with `VITE_WORKER_URL`; her ID token; fire-and-forget),
  called after request, confirm, decline, suggest, cancel succeed (never on a refusal).
- Config: `.env.example` `VITE_WORKER_URL=` (empty), `wrangler.toml` comment for `ALLOWED_ORIGIN`/`APP_URL` (no values).
- `pushTokens/*` stays closed to the app (default-deny), proved by the rules test.

## Review fixes (independent review: nothing must-fix)
- Fixed (should-fix, V-1): repeating `POST /api/push` for the same change within the 10 minutes could flood the other
  person's phone. Each event now pushes **once**: before sending, the Worker creates `pushSent/{bell}_{item}_{itemTime}`
  only if it doesn't exist (Firestore precondition); a repeat is refused. A later change of the same kind (new item
  time) still pushes. Tests: unit `V-1: asking again for the same change sends nothing`, emulator (same, through real
  Firestore), rules (`pushSent/*` closed to the app). Mutation "no once-only record" caught.
- Fixed (nits): the app's request uses `keepalive` (survives closing the tab); every `/api` answer carries
  `Vary: Origin`; C-066 notes that gone tokens should be removed in the phone-registration story.
- Not changed: cancelling a suggested booking pushes its original day and time — the same as its bell item (NTF-001).
- Found by the emulator test (full suite 21:56): Firestore answers a failed "must not exist" precondition with
  **409 ALREADY_EXISTS**, not 400 FAILED_PRECONDITION, so a repeated call threw instead of being refused.
  `firestoreRest().commit` now treats it as "precondition failed" (false). The expiry job's `updateTime` precondition
  is unchanged (still 400).
- Added (AC-2, "failures logged"): the Worker logs every push that still fails after its retry, and any error, with
  the event and counts only (`push confirmed b1: 0 sent, 1 failed after retry`, `push expired b1: error quota`) —
  never a phone token or secret. The cron job no longer swallows expiry-push errors. Tests: `push-route.test.ts`
  "failures are logged, never silent" (route + cron, and that no token appears in the log). Mutation "drop the log"
  caught.

## Proved
Full local suite on `da2ba44` (after merging `origin/dev` with NTF-007), under the emulator lock, 2026-12-27 00:25–00:44 IST:
- Unit (`check`): 48 files, 411 tests passed. Lint + typecheck clean. Build OK.
- Worker: 5 files, 40 tests passed (push core, route, CORS, FCM body, expiry pushes, logging).
- Rules/emulator: 40 files, 124 tests passed (including `push-events.test.ts`: AC-1, once-only, AC-2, stranger, tokens and `pushSent` closed).
- Plan checks (`generate` with no diff, `lint-plan`, `test-tools`): OK.
- e2e: 151 passed, 5 failed under load; re-run alone: `hide-service`, `packages`, `whatsapp-buttons` all passed (load
  flakes, unrelated to this story); `owner-sign-in` AC-1 [iphone] fails alone too — the known local-Windows-WebKit-only
  failure ("rewinding of the data stream"), which also fails on `dev` and passes in CI.
- Tests first: the core tests (`push.test.ts`) were written first and seen failing (module missing, then each guard);
  the route and logging tests were written alongside their code and each proved by a mutation that made it fail
  (M1 no customer/owner check, M2 no freshness check, M3 no retry, M4 retrying gone phones, M5 CORS for any origin,
  M6 no once-only record, M7 no failure log).
- Note: one earlier run did not start e2e because a stale Vite lock file (`node_modules/.vite/lock`, its PID reused by
  another program) blocked the dev server; removed, then re-ran as above.
