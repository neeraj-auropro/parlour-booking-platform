# Implementation review: FND-008 Cloudflare Worker skeleton
**Status**: Done
**Branch**: story/FND-008-worker-skeleton  ·  **Issue**: #9  ·  **PR**: —

## Plan

### Approach
A new package `worker/` (TypeScript, Cloudflare Workers, free plan — D-001), separate from the app.

- `GET /health` → `200 {"ok": true, "version": <VERSION>}`; `VERSION` is set at deploy time
  (`wrangler deploy --var VERSION:<git sha>`), `"dev"` locally (AC-2).
- Every `/api/*` route is **protected**: it needs `Authorization: Bearer <Firebase ID token>`.
  Missing, malformed or invalid → `401 {"error": "unauthorized"}` (AC-1). `GET /api/whoami` returns
  the verified uid (the example protected endpoint; real jobs come with BKG-011, NTF-004…).
- Token verification with `jose` 6.2.19 `jwtVerify` against Google's Firebase signing keys
  (`createRemoteJWKSet` on the securetoken JWKS URL): algorithm RS256, **signature**, **audience**
  = project ID, **issuer** = `https://securetoken.google.com/<project>`, **expiry**, and a non-empty
  `sub` (V-1). The key set is injected, so tests sign their own tokens with a generated key pair.
- Config: `FIREBASE_PROJECT_ID` is a plain `[vars]` value in `wrangler.toml` (not secret). Secrets
  (later: the FCM service account) come only from Worker secrets (`wrangler secret put`) or a local,
  git-ignored `.dev.vars`; none are in the repo (V-2).
- **C-010 (assumption, same principle as C-009):** deploying needs a free Cloudflare account, which
  the person must create (D-007: account sign-ups stop for the person). AC-2 is proved on the real
  Workers runtime locally (`wrangler dev`, workerd); the first real deploy happens with the person.

Tooling: `wrangler` 4.171.0 (engines `node >=22.12` ✓), `@cloudflare/workers-types`, TypeScript
6.0.3, Vitest 5.1.2, Prettier 3.10.1, all exact. npm 11 install scripts: `esbuild` and `workerd`
**approved** (they install the platform binary `wrangler dev` needs). APIs checked: `jwtVerify`,
`createRemoteJWKSet`, `createLocalJWKSet`, `generateKeyPair`, `SignJWT`, `exportJWK`.

CI: a new **Worker checks** job (skips until `worker/package.json` exists) runs `npm ci` and
`npm run check` in `worker/`; it is added to the merge command's required checks (and the CI test
that keeps that list equal to CI's jobs).

### Files
| File | Change |
|---|---|
| `worker/package.json`, lockfile, `.npmrc`, `.nvmrc`, `.prettierrc.json` | package (same pinning rules as `web-ui/`) |
| `worker/wrangler.toml` | name, entry, compatibility date, `[vars] FIREBASE_PROJECT_ID` |
| `worker/src/index.ts`, `src/auth.ts` | router, health, protected API, token verification |
| `worker/tsconfig*.json` | strict; src with Workers types, tests with Node types |
| `worker/test/worker.test.ts` | AC-1, AC-2 (handler), V-1, V-2 |
| `worker/test/runtime.test.ts` | AC-2 on the local Workers runtime (`wrangler dev`) |
| `.github/workflows/ci.yml`, `tools/merge-pr.py`, `tools/tests/test_ci_workflow.py` | Worker checks job; required check list |
| `README.md`, `CONTRIBUTING.md`, `knowledge/clarification-index.md` | commands; C-010 |

### Data & rules
None.

### Tests
| ID | Test | Asserts |
|---|---|---|
| AC-1 | `AC-1: a protected endpoint refuses a request without a valid token with 401` | no header, wrong scheme, garbage token → 401 JSON; valid token → 200 with uid |
| AC-2 | `AC-2: /health returns OK with the deployed version` | handler: 200 `{ok:true, version}` from `VERSION`; `"dev"` when unset |
| AC-2 | `AC-2: the Workers runtime serves /health with the version` | starts `wrangler dev --var VERSION:…` locally, GET `/health` → 200 with that version (C-010) |
| V-1 | `V-1: … wrong signature` / `… wrong audience` / `… wrong issuer` / `… expired` / `… missing subject` / `… wrong algorithm` | each → 401 (one test each) |
| V-2 | `V-2: no secrets in the worker's files; config holds only public values` | `wrangler.toml` `[vars]` only `FIREBASE_PROJECT_ID`; no private-key / API-key patterns in `worker/` sources; `.dev.vars` git-ignored |

### Risks
| Risk | Caught by |
|---|---|
| A token check silently skipped | V-1 one test per check |
| Endpoint accidentally public | AC-1 |
| Secret committed | V-2 + gitleaks hook |
| Runtime differs from Node | AC-2 runtime test on workerd |

### Out of scope
- Real deployment (C-010); FCM sending → NTF-004; cron jobs → BKG-011, NTF-005/006.

### Approval
Approved under the standing approval of 2026-12-04 (D-007).

## Built

| Commit | What |
|---|---|
| `45ef08f` | `worker/` package (src, tests, wrangler.toml, tsconfigs, pinning files, Prettier); CI **Worker checks** job; `tools/merge-pr.py` required checks + tool tests; README, CONTRIBUTING, WORKFLOW; C-010 |

Differences from the plan: none in behaviour. ESLint is not set up in `worker/` (format + strict
type check + tests only), to keep the skeleton small; recorded as a deviation.

## Proved

### Failing first (2026-12-04)
```
FAIL test/worker.test.ts — Cannot find module '../src/index'
FAIL test/runtime.test.ts — http://127.0.0.1:8799/health did not answer within 90000 ms   (no worker/config yet)
```

### Passing
`worker/`: `npm run check` exit 0 — Prettier clean, `tsc -b` clean, `Tests 10 passed (10)` incl.
`AC-2: the Workers runtime serves /health with the version` (real `wrangler dev`/workerd, local).
Tool tests: `Ran 23 tests OK` (required checks now include `Worker checks`).

### Mutations (each reverted)
| Mutation | Result |
|---|---|
| audience not checked | V-1 failed |
| issuer not checked | V-1 failed |
| empty subject accepted in `verifyFirebaseToken` | first **not caught** (the route's `!uid` also rejects it — defence in depth); test strengthened to call the verifier directly → V-1 failed |
| `/api/*` not protected | AC-1 + V-1 failed (7) |
| `/health` ignores `VERSION` | AC-2 failed |

## Verified

| §9 item | Verdict | Evidence |
|---|---|---|
| **AC-1** 401 without a valid token | ✅ | `AC-1:` test; mutation caught |
| **AC-2** `/health` OK with version | ✅ | handler test + real Workers runtime test (local, C-010); mutation caught |
| **V-1** signature, audience, issuer, expiry (+ subject, algorithm) each tested | ✅ | six `V-1:` tests; mutations caught |
| **V-2** secrets only from Worker secrets | ✅ | `V-2:` test (`[vars]` only `FIREBASE_PROJECT_ID`, no key patterns, `.dev.vars` ignored); gitleaks |
| Standard checks — infra | ✅ | clean clone via CI; README/CONTRIBUTING updated |
| Process rows | ✅ | `🟢 S0 READY FND-008`; branch from `dev` after FND-007; D-007; tests first |
| PR template, `Closes #9`, CI green | ⏳ | at merge |
| `/review-pr` | ⏳ | at review |

## Review fixes (PR #80)

Independent review: nothing blocking; two should-fix (token checks thinner than Google's list, no
failure tests for them), all fixed, plus notes:

| Finding | Fix | Proved by (mutation fails it) |
|---|---|---|
| `kid` not required | header must be RS256 with a non-empty `kid` | `V-1: a token without a key id (kid) is refused` |
| future `iat` accepted (jose checks it only with `maxTokenAge`) | `iat` must be ≤ now + 5 s | `V-1: a token issued in the future is refused` |
| `auth_time` not checked | `auth_time` required and ≤ now + 5 s | `V-1: a token without auth_time, or with auth_time in the future, is refused` |
| `sub` length not enforced | `sub` 1–128 characters | `V-1: a subject longer than 128 characters is refused` |
| Google key outage looked like "signed out" (401) | key-fetch timeout / network error → **503** `{error:'unavailable'}` | `V-1: when Google keys cannot be fetched the answer is 503, not 401` |
| Runtime test used a fixed port (could hit a stale Worker) | random free port per run | — |
| CORS absent (no spec mentions it) | recorded as open clarification **C-011** for the first story that calls the Worker from a browser | — |
| New required check vs older PRs | one line in WORKFLOW *Merging*: re-run or push once | — |

While fixing, the existing AC-1 test caught a regression in my change: a garbage token made jose
throw a plain `TypeError` while decoding the header, which my outage rule counted as 503. Header
decoding now has its own handler that always answers "invalid".

After the fixes: `worker/` `npm run check` exit 0 — `Tests 15 passed (15)`.

## Deviations
C-010 (deploy later with the person's account; AC-2 proved on the local Workers runtime). No ESLint
in `worker/` yet.
