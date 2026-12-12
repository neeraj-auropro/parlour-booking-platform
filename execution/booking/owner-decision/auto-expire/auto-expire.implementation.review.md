# Implementation review: BKG-011 Expire unanswered requests
**Status**: Done
**Branch**: story/BKG-011-auto-expire  ·  **Issue**: #38  ·  **PR**: #110

## Plan

### Approach
- **Expiry job (AC-1)**: the Cloudflare Worker (free plan, D-001) gets a cron trigger every 5 minutes. It asks
  Firestore (REST, as a service account, so the security rules don't apply) for bookings with status
  `requested`, and expires each one whose `createdAt + expiryHours` has passed **by the Worker's clock** (V-1:
  server time; the phone's clock is never involved). Per booking, one commit: `status: 'expired'`,
  `expiredAt: request time`, guarded by the booking's `updateTime` (if the owner confirmed or declined it a
  moment earlier, the commit fails and nothing changes), and its hold removed from `slots/{date}` (the time
  reopens, C-040).
- **Customer invited to book again**: her booking page shows "Request expired", that the parlour couldn't
  answer in time, and **Book again**. The owner's Requests list already hides expired requests (BKG-006).
- **Credentials**: the service-account key is a Worker secret (`FIREBASE_SERVICE_ACCOUNT`, never in the repo).
  Without it (or the emulator host) the job logs that it is not configured and does nothing.

### Tests
| ID | Test | Level |
|---|---|---|
| AC-1 | `AC-1: a request older than the expiry setting becomes Expired, the slot reopens, and the customer is invited to book again` | worker unit (fake Firestore) + emulator + screen |
| V-1 | `V-1: expiry is judged on server time, never the customer's phone clock` | worker unit + emulator |

### Out of scope
Notifying the customer by push (NTF), the suggested-time expiry (BKG-009), deploying the Worker (needs the
person's Cloudflare and Firebase accounts — C-044).

### Approval
Approved under the standing approval of 2026-12-04 (D-007). Plan written 2026-12-12.

## Built
- `web-ui/src/shared/expireRequests.ts` (used by the Worker): `firestoreRest` (runQuery / commit over Firestore's REST API), `expireRequests(fs, now)`
  (requests whose `createdAt + expiryHours` ≤ the Worker's `now` → one commit each: Expired + `expiredAt` request
  time, guarded by the booking's `updateTime`, and its hold removed from `slots/{date}`), `serviceAccountToken`
  (Google's JWT-bearer flow, Firestore scope only).
- `worker/src/index.ts`: `runExpiry(env)` and the `scheduled` handler; `wrangler.toml` cron every 5 minutes. Env:
  `FIREBASE_SERVICE_ACCOUNT` secret, or `FIRESTORE_EMULATOR_HOST` in development; otherwise "not configured".
- Customer booking page: "Request expired", "The parlour couldn't answer in time, so the time was released.
  Please choose another time." and **Book again**.

## Proved
| ID | Test | Result |
|---|---|---|
| AC-1 | worker `test/expire.test.ts` (only the old request; exact commit: status, server time, updateTime guard, hold removed; an answer that arrived first is left alone), emulator `web-ui/tests/rules/auto-expire.test.ts` (old → Expired with expiredAt; fresh and confirmed untouched; only its hold removed, lastHold kept; second run changes nothing), screen `status.test.tsx`, e2e `web-ui/e2e/auto-expire.spec.ts` (her open page turns "Request expired" with Book again; the time is free again) | pass |
| V-1 | worker (exactly at createdAt + expiryHours it expires, a second before it doesn't; the request's own expiry setting is used), emulator (3 h 59 min vs 4 h by the server's clock) | pass |

Worker tests failed first (module missing); the emulator test was written after the module and is backed by
mutations. **Mutations** (each failed a test): boundary `>=`, no updateTime guard, hold not removed. Cron
wiring: not configured → nothing; emulator → admin calls to the emulator.

## Verified
| Item | Evidence |
|---|---|
| ui: prototype `#booking-status` | `screenshots/` "Request expired" with Book again, Android and iPhone |
| data | no rules change (the job writes as a service account); one commit per booking with an updateTime guard |
| process: checks | web-ui `npm run check` 274 tests, build ok, rules 94 tests; worker `npm run check` 20 tests; expiry and requests e2e 8/8 |

## Deviations
- C-044 (open, needs the person): going live needs the real Firebase project, a service-account key stored as
  the Worker secret, and the Cloudflare account. Nothing is deployed by this story.

## Review fixes (PR #110 review: nothing must-fix)
- Only a real "changed meanwhile" (400 FAILED_PRECONDITION) counts as skipped; any other failure (permissions,
  quota) is reported per request and the others still expire; the cron logs failures with status only.
- A malformed service-account secret fails with "service account JSON invalid", never echoing it.
- Emulator test: the owner answers between the job's read and write — the booking stays as she answered it
  (removing the updateTime guard failed it).
- Free-plan limits (calls per run, daily reads) recorded in C-044, with the index-based fix if it ever grows.
- CI fix: the expiry module has no dependencies and lives in `web-ui/src/shared/expireRequests.ts` (the web app
  stays self-contained — its scaffold tests copy only `web-ui/`); the Worker imports it from there; the
  service-account sign-in (jose) is `worker/src/serviceAccount.ts`.
