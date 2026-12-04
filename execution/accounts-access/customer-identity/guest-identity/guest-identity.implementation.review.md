# Implementation review: ACC-003 Book as a guest
**Status**: Done
**Branch**: story/ACC-003-guest-identity  ·  **Issue**: #12  ·  **PR**: —

## Plan

### Approach
- **Screen** `src/booking/BookDetails.tsx` at `/book/details` (prototype `#book-details`): back to
  `/book/slots`, "Your details", helper "So the parlour can reach you about this booking. No account
  needed.", **Name**, **Phone (WhatsApp)** (`inputmode=tel`, `autocomplete=tel`), optional **Note for
  the parlour**, and a sticky **Review booking** button. The prototype's "Or sign in with Google" is
  ACC-004 and is not built here. The booking screens are a lazy chunk (`/book/*`), so Firebase never
  loads on the home page.
- **Validation** (`src/booking/phone.ts`, AC-2): the number is normalised (spaces, dashes, a `+91`,
  `91` or leading `0` removed) and must be 10 digits starting 6–9. Exact messages, shown under the
  field and linked to it: "Enter your name.", "Enter a 10-digit mobile number.", "Mobile numbers
  start with 6, 7, 8 or 9." Nothing is saved or navigated while there is an error.
- **Identity** (AC-1, D-008): on a valid submit the app reuses the current session or signs in
  **anonymously**, then writes `customers/{uid}` = `{ name, phone, guest: true, updatedAt:
  serverTimestamp() }` and continues to `/book/confirm` (BKG-003 placeholder). The booking itself will
  carry this uid and the phone (BKG-003), which is how it is "linked to that number".
- **Rules**:
  - `customers/{uid}`: read by that user or the owner; create/update only by that user, only the
    fields `name`, `phone`, `guest`, `updatedAt`, with `phone` matching `^[6-9][0-9]{9}$`, `name`
    1–60 characters and `updatedAt == request.time`; no deletes.
  - `bookings/{id}` (written by BKG-003; read rules now, for V-1): read only if
    `resource.data.customerId == request.auth.uid`, or by the owner; no writes yet. A guessed ID
    gives "permission denied", not the document.
- Backend: `AuthBackend.signInGuest()` (Firebase `signInAnonymously`) and a `CustomerStore` with
  `saveGuest(uid, name, phone)`; tests use fakes.

### Files
| File | Change |
|---|---|
| `firestore.rules` | `customers`, `bookings` (read) |
| `web-ui/src/booking/{BookDetails,phone,customerStore,routes}.ts(x)` | screen, validation, store |
| `web-ui/src/auth/{backend,firebaseBackend}.ts`, `src/test/fakeAuth.ts` | `signInGuest` |
| `web-ui/src/app/routes.tsx` | lazy `/book/*` |
| `web-ui/src/booking/booking.test.tsx`, `phone.test.ts` | AC-1, AC-2 unit |
| `web-ui/tests/rules/customers.test.ts`, `bookings.test.ts` | V-1, V-2, field rules |
| `web-ui/e2e/guest-details.spec.ts` (+ evidence screenshots) | Android + iPhone |

### Data & rules
Writes `customers/{uid}` (own). Reads nothing. Rules tests for all six identities.

### Tests
| ID | Test | Level |
|---|---|---|
| AC-1 | `AC-1: a visitor enters a name and a 10-digit mobile number and continues; she is signed in as a guest and her details are saved` (unit, fakes) + e2e (anonymous session, `customers` doc holds the number) | unit, e2e |
| AC-2 | `AC-2: an invalid phone number is explained exactly and the booking does not proceed` (unit, each wrong form) + `phone.test.ts` normalisation table + e2e | unit, e2e |
| V-1 | `V-1: a guest can read only her own bookings, never another guest's, even with a guessed ID` (rules) | rules |
| V-2 | `V-2: a customer record (with the phone number) is readable only by that person and the owner` (rules) + customers writes restricted to own doc and valid fields | rules |

### States
Loading (button busy while signing in/saving), error (field errors; save failure → ErrorState-style
alert with retry by pressing again), success (navigates). Empty: n/a.

### Risks
| Risk | Caught by |
|---|---|
| Another customer reads a phone number | V-2 rules |
| Guest reads others' bookings by ID | V-1 rules |
| Malformed or someone else's customer doc written | customers write rules tests |
| Firebase pulled into the home page | lazy `/book/*` chunk; FND-005 V-1 test style check on `index.html` |

### Out of scope
Google sign-in and linking guest bookings (ACC-004); profile editing (ACC-005); creating bookings
(BKG-003); service/slot selection (BKG-001/002).

### Approval
Approved under the standing approval of 2026-12-04 (D-007).

## Built

| Commit | What |
|---|---|
| `d06ae4b` | rules (`isOwner()` helper, `customers`, `bookings` read); `src/booking/{BookDetails,phone,customerStore,firebaseCustomerStore}`; `signInGuest` in auth backend + fake; lazy `/book/details` (+ placeholders `/book/slots`, `/book/confirm`); tests (unit, rules, e2e); evidence spec per story; screenshots |

Differences from the plan: the note field is passed to the confirm step (BKG-003 stores it with the
booking); the FND-006 deny-all test now lists only collections no story has opened yet (`users`,
`customers`, `bookings` have their own tests). The evidence spec now needs `EVIDENCE_STORY` too.

## Proved

### Failing first (2026-12-04)
`src/booking/*.test.*` — `Failed to resolve import "./customerStore"` / `"./phone"`;
`npm run test:rules` — customers 3 failed, bookings 1 failed (deny-all), write-deny tests passed.

### Passing
- `npm run check` exit 0 — `Tests 61 passed (61)`.
- `npm run test:rules` exit 0 — `Test Files 6 passed (6)  Tests 19 passed (19)`.
- `npm run test:e2e` exit 0 — guest AC-1/AC-2 on `[android]` 360 px and `[iphone]` (+ ACC-001 specs).
- Screenshots (`screenshots/`): Android + iPhone, light + dark, details and error states.

### Mutations (each reverted)
| Mutation | Result |
|---|---|
| numbers starting 5 accepted | AC-2 failed (2) |
| existing session never reused | AC-1 failed |
| customers readable by any signed-in user | V-2 failed |
| bookings readable by any signed-in user | V-1 failed |
| database accepts any phone | AC-2 rules failed |

## Verified

| §9 item | Verdict | Evidence |
|---|---|---|
| **AC-1** | ✅ | unit `AC-1:` ×3 (save + continue, session reuse, save failure) + e2e (anonymous session, `customers` doc with the number) |
| **AC-2** | ✅ | unit `AC-2:` (3 wrong numbers, missing name) + `phone.test.ts` + rules (database refuses bad data) + e2e |
| **V-1** | ✅ | rules `V-1:` (own booking only, guessed ID refused; no writes yet) |
| **V-2** | ✅ | rules `V-2:` (customer record only self + owner; only owner lists) |
| ui: prototype / states / 360 px + iPhone / console / keyboard / motion & contrast | ✅ | screenshots vs `#book-details`; error + busy states; e2e both devices; fields labelled, errors linked (`aria-invalid` + description); UI kit tokens |
| data: rules in same PR; rules tests all identities | ✅ | `firestore.rules`; customers + bookings tests (6 identities) |
| data: transactions | ✅ | n/a (single own-document write) |
| data: server timestamps | ✅ | `updatedAt: serverTimestamp()`; rules require `== request.time` |
| data: no personal data public | ✅ | phone only in `customers/{uid}` (self + owner) |
| Process rows | ✅ | `🟢 S1 READY ACC-003`; branch from `dev` after ACC-001; D-007; tests first; check/rules/e2e pass |
| PR template, `Closes #12`, CI green | ⏳ | at merge |
| `/review-pr` | ⏳ | at review |

## Review fixes (PR #82)

Independent review: no blocking issues; four should-fix, all fixed:

| Finding | Fix | Proved by |
|---|---|---|
| Any existing session was reused and saved as `guest: true` — a Google customer (ACC-004) or the owner on her phone would get a wrong record | the session is reused as it is (a real account is never replaced by an anonymous one) and `guest` = whether the session is anonymous; **rules enforce** `guest == (sign_in_provider == 'anonymous')` | unit `AC-1: a signed-in account is reused as it is…` (guest:false, no anonymous sign-in); rules `AC-1: the guest flag must match how she is signed in` |
| `setDoc` without merge would wipe later fields (architecture lists visit stats on `customers`); `hasOnly` would block them | `setDoc(..., { merge: true })`; rules: create = exactly the four fields, update = only those four may change (`diff().affectedKeys()`), other fields kept | rules `AC-1: updating her details keeps other fields (e.g. visit stats), which she cannot change or wipe` |
| Name > 60 characters was refused by the database with a misleading "connection" message | `maxLength={60}` and a check: "Keep your name to 60 characters or fewer." | unit `AC-2: a name longer than 60 characters…` |
| A tap before the saved session was restored could replace a Google/owner session with a new anonymous one | the button waits (busy) until the first auth event | unit `AC-1: until the saved session is restored the button waits…` |
| Notes | Back link labelled "Back to pick a time"; **bookings `list` stays closed on purpose** — ACC-007 / CX-010 / the owner's views add `allow list` with a customer filter (or owner); the booking note travels in navigation state and BKG-003 must store it | — |

After the fixes: `npm run check` → `Tests 64 passed (64)`; `npm run test:rules` → `Tests 21 passed (21)`;
`npm run test:e2e` → 10 passed.

## Deviations
None beyond the notes in Built (Google sign-in button left to ACC-004).
