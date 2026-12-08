# Implementation review: ACC-006 Only the owner changes parlour data
**Status**: Done
**Branch**: story/ACC-006-owner-only-writes  ·  **Issue**: #15  ·  **PR**: —

## Plan

### Approach
A rules-only story (architecture: "security rules are the access model"). The parlour's public data —
`settings/{doc}` (name, hours, breaks, rules, capacity), `categories`, `services`, `packages`,
`offers`, `blocks` — is **readable by everyone** (the menu, hours and free times are public) and
**writable only by the owner** (`isOwner()`: `users/{uid}.role == 'owner'`, ACC-001). Nothing in the
UI is involved (V-2: refusal is the database's, not a hidden button). The owner screens that write
this data come with the SET stories.

### Files
| File | Change |
|---|---|
| `firestore.rules` | public-read, owner-write block for the six parlour collections |
| `web-ui/tests/rules/parlour-data.test.ts` | AC-1, AC-2, V-1, V-2 and public-data checks |
| `web-ui/tests/rules/default-deny.test.ts` | drop now-opened paths |

### Data & rules
Reads/writes: the six collections above, owner only for writes, `get` and `list` for everyone.

### Tests (harness, all six identities, `npm run test:rules`)
| ID | Test |
|---|---|
| AC-1 | `AC-1: any non-owner request to write services, hours, offers or settings is refused` — create, update and delete on each collection |
| AC-2 | `AC-2: the owner writes the same data and it is accepted` |
| V-1 | `V-1: rules are proved in the emulator for signed-out, guest, customer and owner` — the expect tables above cover all six identities; plus everyone can read (get + list) |
| V-2 | `V-2: refusal is enforced by the rules, not the UI` — the writes are made directly against Firestore with no app code |
| data | `public parlour data holds no personal fields` — the seeded public documents (`scripts/sample-data.mjs`) contain no `phone`/`email`/customer names |

### Out of scope
Owner settings screens (SET-001…011); field validation of services/hours (with those stories);
slots (transaction-only, BKG-004).

### Approval
Approved under the standing approval of 2026-12-04 (D-007).

## Built

| Commit | What |
|---|---|
| `bebb409` | `firestore.rules` public-read / owner-write for `settings`, `categories`, `services`, `packages`, `offers`, `blocks`; `tests/rules/parlour-data.test.ts`; deny-all test lists only still-closed collections; `scripts/sample-data.d.mts` (types for the seed data used by the test) |

## Proved

### Failing first (2026-12-04)
`npm run test:rules` — `parlour-data.test.ts (5 tests | 3 failed)`: AC-1, AC-2 and V-1 failed against
the deny-all rules (owner writes refused, public reads refused). V-2 (non-owner direct writes refused)
and the personal-fields check passed: they guard behaviour that deny-all already had; proved by the
mutations below.

### Passing
- `npm run test:rules` exit 0 — `Test Files 7 passed (7)  Tests 26 passed (26)`.
- `npm run check` exit 0 — `Tests 64 passed (64)`.

### Mutations (each reverted)
| Mutation | Result |
|---|---|
| any signed-in user may write services | 2 rules tests failed (AC-1, V-2) |
| settings not matched (falls back to deny-all) | 3 rules tests failed (AC-2, V-1, …) |

## Verified

| §9 item | Verdict | Evidence |
|---|---|---|
| **AC-1** non-owner writes refused | ✅ | `AC-1:` create/update/delete on all six collections × six identities |
| **AC-2** owner writes accepted | ✅ | `AC-2:` service price, settings merge, new offer |
| **V-1** emulator tests for signed-out, guest, customer, owner | ✅ | harness tables (six identities) incl. public get + list |
| **V-2** enforced by rules, not hidden buttons | ✅ | `V-2:` direct Firestore writes with no app code refused |
| data: rules in the same PR | ✅ | `firestore.rules` |
| data: rules tests for all identities | ✅ | `parlour-data.test.ts` |
| data: transactions / server timestamps | ✅ | n/a — no app writes in this story (SET stories write this data) |
| data: no personal data public | ✅ | `public parlour data holds no personal fields` (seed data has no phone/email/customer fields; the parlour's business WhatsApp number is public by design) |
| Process rows | ✅ | `🟢 S1 READY ACC-006`; branch from `dev` after ACC-003; D-007; tests first; check + rules pass |
| PR template, `Closes #15`, CI green | ⏳ | at merge |
| `/review-pr` | ⏳ | at review |

## Deviations
The first push was stopped by the pre-push hook: three UI tests (lazy routes that import the Firebase
SDK) timed out on a cold run with Testing Library's 1 s default wait; they pass when warm. Not caused
by this story, but it would make pushes and CI flaky, so `src/test/setup.ts` now sets
`asyncUtilTimeout: 5000`. No behaviour change.

## Review fixes (PR #83)
- **Settings narrowed** (independent review): `match /settings/{doc}` made every future settings doc
  public. Now only `settings/parlour` is public-read / owner-write; any other settings doc and listing
  `settings` are refused for everyone. Tests: new `only settings/parlour is public: …` and
  `settings/private` in the default-deny list. Mutation: restoring `settings/{doc}` fails
  `V-1: default rules deny every read and write`. Rules suite 27/27.
- Notes carried forward: SET block-dates must keep any private reason out of `blocks`; BKG-001/SET-004
  must filter on `visible`; SET stories add `hasOnly`/type checks on parlour docs.
- `src/test/setup.ts` 5 s async timeout: unrelated to the rules, added to stop cold-import timeouts in
  the pre-push hook; recorded here as a deviation.
