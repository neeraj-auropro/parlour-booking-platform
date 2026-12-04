# Implementation review: FND-007 Security rules test harness
**Status**: Done
**Branch**: story/FND-007-rules-test-harness  ·  **Issue**: #8  ·  **PR**: —

## Plan

### Approach
`web-ui/tests/rules/harness.ts` wraps `@firebase/rules-unit-testing` 6.0.0
(`initializeTestEnvironment`, `authenticatedContext(uid, tokenOptions)`, `unauthenticatedContext`,
`withSecurityRulesDisabled`, `assertSucceeds`, `assertFails` — all present) with the five
identities every data story must prove (architecture principle 1):

| Identity | Context |
|---|---|
| `signedOut` | unauthenticated |
| `guest` | uid `guest`, `sign_in_provider: 'anonymous'` |
| `customer` | uid `customer`, Google sign-in, email |
| `otherCustomer` | uid `other-customer`, Google sign-in, email |
| `owner` | uid `owner`, email sign-in, **and** `users/owner` seeded with `role: 'owner'` (how rules will recognise the owner, per the data model) |

API — one line per identity:
```ts
const h = await rulesHarness('booking-rules')              // own demo- project, repo firestore.rules
await h.seed((db) => db.doc('bookings/b1').set({ customerId: 'customer' }))
await h.expect((db) => db.doc('bookings/b1').get(), {
  signedOut: 'denied', guest: 'denied', customer: 'allowed', otherCustomer: 'denied', owner: 'allowed',
})
```
`expect` runs the operation once per identity and collects every mismatch, then fails with one
message naming each identity, what was expected and what happened — so a wrong rule is reported
precisely, not just "a test failed". `h.allowed(id, op)` / `h.denied(id, op)` exist for single
checks. Each harness uses its own `demo-` project, so test files never share data.
`h.cleanup()` in `afterAll`. Rules come from the real `firestore.rules` by default; a test may pass
rules text (used by the self-test).

The FND-006 V-1 deny-all test is rewritten on the harness (same assertions, all five identities).

### Files
| File | Change |
|---|---|
| `web-ui/tests/rules/harness.ts` | the harness |
| `web-ui/tests/rules/harness.test.ts` | AC-1 and V-1 self-tests |
| `web-ui/tests/rules/default-deny.test.ts` | uses the harness, all five identities |
| `CONTRIBUTING.md` §3 | how to write a rules test with the harness |

### Data & rules
No rule changes. Self-tests use rule text inside the test (never the real file).

### Tests (run by `npm run test:rules`, in CI)
| ID | Test | Asserts |
|---|---|---|
| AC-1 | `AC-1: the harness checks one operation for all five identities, one line each` | with test rules "owner reads, customers read their own doc", `h.expect` passes for the correct expectation table; `h.allowed`/`h.denied` work; the owner is recognised through `users/owner` |
| AC-1 | `AC-1: each identity has the documented token` | rules that expose `request.auth` facts (signed in, provider anonymous / google.com, uid) behave as documented per identity |
| V-1 | `V-1: a deliberately wrong rule fails the harness self-test, naming the identities` | rules that wrongly let **any signed-in user** read a private doc; the correct expectation table **rejects** with a message naming `guest` and `otherCustomer` as "expected denied, was allowed" |

### Risks
| Risk | Caught by |
|---|---|
| Harness that never fails (always passes) | V-1 |
| Owner identity not what rules will see | AC-1 owner-role test |
| Tests sharing data | one demo project per harness |

### Out of scope
- Real rules for any collection → ACC-006, ACC-007 and the data stories.

### Approval
Approved under the standing approval of 2026-12-04 (D-007).

## Built

| Commit | What |
|---|---|
| `b97d488` | `tests/rules/harness.ts`, `tests/rules/harness.test.ts`, `tests/rules/default-deny.test.ts` on the harness, CONTRIBUTING §3 |

Difference from the plan: the harness decides "denied" itself (permission-denied error) and
**rethrows any other error**, so a broken path or a stopped emulator can never pass as "denied".

## Proved

### Failing first (2026-12-04)
`npm run test:rules`: `FAIL tests/rules/harness.test.ts — Cannot find module './harness'`.
First run with the harness: the token test failed on my own probe path (`probe/self/customer` has an
odd number of segments) → changed to `self/customer`; lint rejected re-rejecting an unknown error →
replaced by the explicit permission check above.

### Passing
`npm run test:rules` exit 0 — `Test Files 3 passed (3)  Tests 6 passed (6)` (harness self-tests,
deny-all on the harness, seed). `npm run check` exit 0 (`Tests 36 passed (36)`).

### Mutations (each reverted)
| Mutation | Result |
|---|---|
| harness never reports mismatches | V-1 failed |
| owner role not seeded | AC-1 failed |
| guest token not anonymous | AC-1 failed |

## Verified

| §9 item | Verdict | Evidence |
|---|---|---|
| **AC-1** one line per identity, runs in CI | ✅ | `AC-1:` ×2 pass; `h.expect` / `h.allowed` / `h.denied`; `test:rules` runs in CI's App checks (rules step, since FND-006) |
| **V-1** wrong rule fails the self-test | ✅ | `V-1:` rejects naming `guest` and `otherCustomer`; mutation caught |
| Standard checks — infra | ✅ | clean clone via CI; no secrets; CONTRIBUTING updated |
| Process rows | ✅ | `🟢 S0 READY FND-007`; branch from `dev` after FND-006; D-007; tests first; check passes |
| PR template, `Closes #8`, CI green | ⏳ | at merge |
| `/review-pr` | ⏳ | at review |

## Review fixes (PR #79)

Independent review: no blocking issues; four should-fix, all fixed:

| Finding | Fix | Proved by |
|---|---|---|
| `expect()` ran identities on shared data: a write allowed for one identity changed what later ones were checked against (create → update, delete → missing) | before **each** identity the harness clears Firestore and re-applies the owner record and every `seed()`; data is restored after `expect` too | new `AC-1: a write allowed for one identity does not change what the next identity is checked against`; mutation (no reset) → exactly that test fails |
| No reset between tests | `h.reset()` forgets seeds and clears data | new `AC-1: reset forgets seeded data between tests` |
| Identities did not cover ACC-003 V-1 ("another guest"); guest = anonymous not recorded; tokens lacked `email_verified` | `otherGuest` identity added (6 identities, a superset of the story's five); **D-008** records guests as anonymous Firebase sign-ins (free, no SMS; rules need a uid); customer/owner tokens carry `email_verified: true` | token self-test covers `otherGuest` |
| V-1 only proved "expected denied, was allowed" | new self-tests: a too-strict rule → `owner: expected allowed, was denied`; a non-permission error is rethrown, not counted as denied | both pass |

After the fixes: `npm run test:rules` → `Tests 10 passed (10)`; `npm run check` → `Tests 36 passed (36)`.

## Deviations
Six identities instead of five (adds `otherGuest`, needed by ACC-003 V-1); D-008 recorded.
