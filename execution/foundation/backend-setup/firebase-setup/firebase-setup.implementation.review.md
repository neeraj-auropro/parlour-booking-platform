# Implementation review: FND-006 Firebase project and local emulators
**Status**: Done
**Branch**: story/FND-006-firebase-setup  ·  **Issue**: #7  ·  **PR**: —

## Plan

### Approach
Local-first (C-009): a `demo-parlour` project ID, which the Firebase emulators accept with no
account, no network and no real data. Firebase config comes only from environment variables.

- **Config** (`web-ui/src/firebase/config.ts`): a pure `firebaseSettings(env)` returns the web
  config and whether to use emulators. Emulators are used only when `env.DEV` **and**
  `VITE_USE_EMULATORS === 'true'`; a production build never connects to emulators (AC-2).
  `web-ui/src/firebase/index.ts` lazily initialises Auth and Firestore; the emulator connection sits
  behind `import.meta.env.DEV`, so Vite removes it from production bundles.
- **Emulators**: root `firebase.json` (Auth 9099, Firestore 8080, `firestore.rules`), `.firebaserc`
  default `demo-parlour`. Root `firebase.json` also switches on CI's existing rules-test step.
- **Rules** (`firestore.rules`): deny everything (V-1); later stories open access.
- **Seed** (`web-ui/scripts/seed.mjs` + `scripts/sample-data.mjs`): writes `settings/parlour`
  (hours, break, rules, capacity), `categories`, `services`, `packages`, `offers` from the
  prototype's SAMPLE data (C-008), creates the owner in the Auth emulator and `users/{uid}` with
  `role: 'owner'`. Idempotent. Reads `.env` (Node's built-in `process.loadEnvFile`).
- **Tooling decision**: `firebase-tools` 15.38.1 cannot be a project dependency — its dependency
  `superstatic@10` declares Node 20/22/24 and our `engine-strict` (FND-001) refuses it on Node 26.
  It runs pinned through `npm exec --engine-strict=false --package=firebase-tools@15.38.1`, so the
  engine check is relaxed for that one command only. `@firebase/rules-unit-testing` 6.0.0 (engines
  `node >=24.12` ✓) and `firebase` 13.4.0 are normal exact dependencies. npm 11 flagged install
  scripts in `@firebase/util` (auto-config defaults) and `protobufjs` (version check): both are
  unneeded and explicitly **denied** (`allowScripts` in `package.json`).
- Java 21 (Temurin) installed with the person's approval (Firestore emulator needs Java; CI already
  sets up Java 21).

Checked present: `initializeApp`, `getFirestore`, `connectFirestoreEmulator`, `getAuth`,
`connectAuthEmulator`, `initializeTestEnvironment`, `assertFails`, `assertSucceeds`;
`firebase --version` → 15.38.1.

### Files
| File | Change |
|---|---|
| `firebase.json`, `.firebaserc`, `firestore.rules` | emulators, demo project, deny-all rules |
| `web-ui/.env.example` | demo config, `VITE_USE_EMULATORS=true`, seed owner (demo-only values) |
| `web-ui/src/firebase/config.ts`, `index.ts`, `src/vite-env.d.ts` | config from env, lazy init, env types |
| `web-ui/scripts/seed.mjs`, `scripts/sample-data.mjs` | seed script and sample data |
| `web-ui/vitest.rules.config.ts` | emulator test config |
| `web-ui/tests/rules/*.test.ts` | AC-1 seed test, V-1 deny-all test |
| `web-ui/tests/unit/firebase-config.test.ts` | AC-1 / AC-2 config + production build test |
| `web-ui/package.json` | `firebase`, `@firebase/rules-unit-testing`; scripts `emulators`, `seed`, `test:rules`; `allowScripts` |
| `web-ui/tsconfig.node.json` | include the rules config |
| `README.md`, `CONTRIBUTING.md` | Java, `.env`, `npm run emulators`, `npm run seed`, `test:rules` |

### Data & rules
Writes (seed, rules bypassed): `settings/parlour`, `categories/*`, `services/*`, `packages/*`,
`offers/*`, `users/{ownerUid}`. Rules: deny all reads and writes.

### Tests
| ID | Test | Asserts |
|---|---|---|
| AC-1 | `AC-1: in development with VITE_USE_EMULATORS=true the app connects to the emulators` | `firebaseSettings` → emulators true, demo project |
| AC-1 | `AC-1: npm run seed fills the emulators with sample services, hours and an owner account` (rules suite) | after `node scripts/seed.mjs` (twice): services and categories exist, `settings/parlour` has 7 days of hours, the owner can sign in to the Auth emulator and `users/{uid}.role === 'owner'`; counts unchanged on the second run |
| AC-2 | `AC-2: production settings never use emulators, even if VITE_USE_EMULATORS is true` | `firebaseSettings({PROD:true, DEV:false, VITE_USE_EMULATORS:'true', …})` → false; demo project ID in production throws |
| AC-2 | `AC-2: a production build points at the configured project and contains no emulator connection` | Vite production build of `src/firebase/index.ts` with `VITE_FIREBASE_PROJECT_ID=parlour-prod-check` and `VITE_USE_EMULATORS=true`: output contains `parlour-prod-check`, no `127.0.0.1`, `9099`, `8080` |
| V-1 | `V-1: default rules deny every read and write` (rules suite) | signed-out and signed-in contexts: `assertFails` on get/set for `settings/parlour`, `services/x`, `bookings/x`, `users/x` |

### Risks
| Risk | Caught by |
|---|---|
| Production talks to emulators | AC-2 unit + build test |
| Seed duplicates data on re-run | AC-1 runs seed twice |
| Rules accidentally open | V-1 |
| CI cannot run emulators | `test:rules` runs in CI (Java 21) once `firebase.json` exists |

### Out of scope
- A real Firebase project, deployment and hosting → later, with the person's sign-in (C-009)
- Rules test harness with five identities → FND-007; opening any access → ACC stories

### Approval
Approved under the standing approval of 2026-12-04 (D-007); Java install approved in chat 2026-12-04.

## Built

| Commit | What |
|---|---|
| `588e86a` | root `firebase.json`, `.firebaserc`, `firestore.rules`; `web-ui/.env.example`; `src/firebase/{config,index}.ts`, `src/vite-env.d.ts`; `scripts/{seed,sample-data}.mjs`; `vitest.rules.config.ts`; tests `tests/rules/{default-deny,seed}.test.ts`, `tests/unit/firebase-config.test.ts`; `package.json` deps, scripts, `allowScripts`; README, CONTRIBUTING |

Differences from the plan: `singleProjectMode` was dropped from `firebase.json` so each rules test
file can use its own `demo-` project ID (isolation). The rules tests use the compat Firestore API
that `@firebase/rules-unit-testing` hands out (types match); the seed script (plain JS) uses the
modular API with that context, which the passing seed test exercises.

## Proved

### Failing first (2026-12-04)
```
FAIL tests/unit/firebase-config.test.ts — Cannot find module '../../src/firebase/config'
FAIL tests/rules/default-deny.test.ts — ENOENT … firestore.rules
FAIL tests/rules/seed.test.ts — The host and port of the firestore emulator must be specified …
```

### Passing
- `npm run check` exit 0 — `Tests 36 passed (36)`; `npm run build` exit 0.
- `npm run test:rules` exit 0 — emulators started (`Detected demo project ID "demo-parlour"`,
  Firestore emulator jar downloaded), `Test Files 2 passed (2)`, emulators shut down.

### Mutations (each reverted)
| Mutation | Result |
|---|---|
| rules `allow read: if true` | V-1 failed |
| production may use emulators (`DEV` check removed) | AC-2 failed |
| emulator connection not behind `import.meta.env.DEV` | AC-2 build test failed |
| seed writes new service IDs each run | AC-1 failed (not idempotent) |
| seed omits the owner role | AC-1 failed |

## Verified

| §9 item | Verdict | Evidence |
|---|---|---|
| **AC-1** proved by named tests | ✅ | `AC-1:` config test + seed test in the emulators (sample services/categories, 7 days of hours, owner signs in, role owner, idempotent); mutations caught |
| **AC-2** proved by named tests | ✅ | `AC-2:` settings test + production build test (configured project present, no emulator host/ports, no demo ID); 2 mutations caught |
| **V-1** default rules deny everything | ✅ | `V-1:` 3 identities × 4 paths × read/write all denied; mutation caught |
| Standard checks — infra: clean clone | ✅ | CI Scaffold tests (fresh clone) and the rules step run on the PR |
| No secrets / personal data | ✅ | gitleaks; `.env.example` holds demo values only; seed refuses non-`demo-` projects |
| README / CONTRIBUTING for new commands | ✅ | README "Local Firebase"; CONTRIBUTING script table + the firebase-tools note |
| Process rows (READY, branch, plan, tests first, check/build, scope, Done) | ✅ | `🟢 S0 READY FND-006`; branch from `dev` after FND-005; D-007; above |
| PR template, `Closes #7`, CI green | ⏳ | at merge |
| `/review-pr` | ⏳ | at review |

## Review fixes (PR #78)

Independent review: no blocking issues; four should-fix:

| Finding | Fix |
|---|---|
| `capacity` was nested in `settings.rules`; `specs/architecture.md` lists it as a top-level field of `settings/parlour` | moved to `settings.capacity` (follows the architecture; not a choice between two sources — the seed had drifted from the spec); test asserts it |
| Changing `SEED_OWNER_EMAIL` left a second owner; removed sample docs lingered; a changed password failed with a misleading message | seed now resets the demo project's accounts in the Auth emulator (emulator-only endpoint), creates the owner fresh, removes sample docs no longer in `sample-data.mjs` and every old owner record; new test `AC-1: changing the owner email or password in .env leaves exactly one owner who can sign in`; first test also plants a stale service and checks it is removed and nothing duplicates. Mutation (old owners kept) → 2 tests fail |
| Production config check happens at first runtime use, not at build | nothing uses Firebase yet, so CI's config-less build is correct today; documented in CONTRIBUTING as a requirement for the deploy story (fail the production build without a real project) |
| `npm exec` firebase-tools deps outside the lockfile; emulator jar downloaded each CI run | accepted for a dev-only tool and documented; CI caching left as a possible `chore/` |

Notes left as-is: AC-2 build test builds the Firebase module as a library (sound for what it checks;
re-target at the real app build when a story wires Firebase in); emulator ports duplicated in
`index.ts`; `packages.items` is free text (SET-005 will decide the package shape).

After the fixes: `npm run check` exit 0 (`Tests 36 passed (36)`); `npm run test:rules` exit 0
(`Tests 3 passed (3)`).

## Deviations
firebase-tools runs via pinned `npm exec` (engine conflict with Node 26, see Plan); `singleProjectMode`
not used.
