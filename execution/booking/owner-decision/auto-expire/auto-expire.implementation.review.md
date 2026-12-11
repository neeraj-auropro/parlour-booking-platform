# Implementation review: BKG-011 Expire unanswered requests
**Status**: In progress
**Branch**: story/BKG-011-auto-expire  ·  **Issue**: #38  ·  **PR**: —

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
