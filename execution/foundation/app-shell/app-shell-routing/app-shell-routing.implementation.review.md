# Implementation review: FND-005 App shell, routing and error handling
**Status**: Done
**Branch**: story/FND-005-app-shell-routing  ·  **Issue**: #6  ·  **PR**: —

## Plan

### Approach
React Router 8.5.3 (peer `react >=19.2.7` ✓; `createBrowserRouter`, `createMemoryRouter`,
`RouterProvider`, `Outlet`, `NavLink`, `useRouteError`, `isRouteErrorResponse` checked present).
One route table, `src/app/routes.tsx`, used by the real app (browser router) and by tests (memory
router):

- **Customer layout** (`src/app/CustomerLayout.tsx`): `<main>` + bottom tab bar (Home, Services,
  Bookings, Me) as in the prototype's customer screens. Routes `/`, `/menu`, `/bookings`, `/me`.
- **Owner layout** (`src/owner/OwnerLayout.tsx`): `<main>` + tab bar (Today, Requests, Calendar,
  Settings) as in the prototype's owner screens. Routes under `/owner/*`, **lazy-loaded** with the
  route `lazy` option so the owner code is a separate chunk that customers never download (V-1).
- Each route renders a small page with its prototype title and "coming in <story>" text — the
  screens themselves are later stories (stubs listed below).
- **Not found** (`src/app/NotFound.tsx`): any unknown URL (customer or owner) → the prototype's
  `#not-found` screen: "This page isn't here", *Go home* link (AC-1).
- **Errors**: every route has `errorElement` → `src/app/ErrorScreen.tsx` (prototype error banner
  style): explains what happened, *Try again* re-runs the route (navigate to the same URL), and
  `logError()` (`src/app/log.ts`) records it (console now; a remote sink later). An app-wide
  `ErrorBoundary` class around the router catches anything outside routes (AC-2).
- `src/main.tsx` renders `<AppErrorBoundary><RouterProvider router={createBrowserRouter(routes)} /></AppErrorBoundary>`;
  `App.tsx` placeholder is removed.

### Files
| File | Change |
|---|---|
| `web-ui/src/app/routes.tsx` | route table (customer, lazy owner, not-found, errorElement) |
| `web-ui/src/app/CustomerLayout.tsx`, `src/app/pages.tsx` | customer layout + placeholder pages |
| `web-ui/src/owner/OwnerLayout.tsx`, `src/owner/pages.tsx` | owner layout + placeholder pages (lazy chunk) |
| `web-ui/src/app/NotFound.tsx`, `ErrorScreen.tsx`, `AppErrorBoundary.tsx`, `log.ts` | not-found, route error screen, app boundary, logger |
| `web-ui/src/main.tsx` | router + boundary; `App.tsx` / `App.test.tsx` removed (replaced by shell tests) |
| `web-ui/src/app/shell.test.tsx` | AC-1, AC-2 + layout tests |
| `web-ui/tests/unit/lazy-owner.test.ts` | V-1 build check |
| `web-ui/package.json`, lockfile | `react-router` 8.5.3 exact |

### Data & rules
None.

### Tests
| ID | Test | Asserts |
|---|---|---|
| AC-1 | `AC-1: an unknown URL shows a friendly not-found page that leads home` (customer and owner paths) | heading "This page isn't here", a *Go home* link; activating it shows the home page; axe clean with landmarks |
| AC-2 | `AC-2: a component that throws shows the error screen with Try again, and the error is logged` | a route whose component throws → `role="alert"` explanation + *Try again*; `logError` called with the error; *Try again* re-renders the route (succeeds the second time) |
| AC-2 | `AC-2: an error outside the routes is caught by the app boundary, explained and logged` | `AppErrorBoundary` around a throwing child |
| V-1 | `V-1: owner routes are a separate lazy chunk that the customer entry does not load` | `vite build` to a temp dir; the entry JS (referenced by `index.html`) does **not** contain owner-only text; another chunk does; the entry imports it only dynamically |
| — | layouts: tab bars are `nav` landmarks with the prototype labels, current tab has `aria-current="page"`, owner area renders after lazy load | |

### States
Error and not-found states are the subject of this story; loading of the lazy owner chunk shows the
Skeleton (FND-004) via the router's hydrate/fallback.

### Risks
| Risk | Caught by |
|---|---|
| Owner code bundled into the customer entry | V-1 build test |
| Errors show a blank screen | AC-2 (route + app boundary) |
| Unknown owner URL shows owner chrome but no page | AC-1 runs an owner path too |

### Stubbed
- Page bodies for `/`, `/menu`, `/bookings`, `/me`, `/owner`, `/owner/requests`,
  `/owner/calendar`, `/owner/settings` — real screens come in CX-001, BKG-001, CX-010, ACC-005,
  ADM-001, BKG-006, ADM-002, SET-001.
- `logError` writes to the console; a remote error sink is not in scope (no paid service, D-001).

### Out of scope
- PWA manifest / install → CX-013; Firebase → FND-006; auth guard on owner routes → ACC-001.

### Approval
Approved under the standing approval of 2026-12-04 (D-007).

## Built

| Commit | What |
|---|---|
| `92b8400` | `react-router` 8.5.3; `src/app/` routes, CustomerLayout, TabBar, Placeholder, NotFound, ErrorPanel, ErrorScreen, AppErrorBoundary, log; `src/owner/` OwnerLayout + pages (lazy); `main.tsx` router + boundary; `App.tsx`/`App.test.tsx` removed; tests `src/app/shell.test.tsx`, `tests/unit/lazy-owner.test.ts` |

Differences from the plan: placeholder pages use one shared `Placeholder` component; the shared
error panel is `ErrorPanel.tsx` (used by the route error screen and the app boundary).

## Proved

### Failing first (2026-12-04)
```
FAIL  src/app/shell.test.tsx
Error: Failed to resolve import "./AppErrorBoundary" …                (shell did not exist)
FAIL  tests/unit/lazy-owner.test.ts > V-1: owner routes are a separate lazy chunk …
AssertionError: an owner chunk exists: expected 0 to be greater than 0
```
First run after building: AC-2 route test failed (`Unable to find role="alert"`): the test's
component threw only once and React retried the render, so it recovered. Test changed to fail until
the test "fixes" it before pressing *Try again* (behaviour unchanged).

### Passing
`npm run check` exit 0 (`Tests 32 passed (32)`), `npm run build` exit 0 —
`OwnerLayout-….js 0.52 kB` and `pages-….js 0.34 kB` are separate chunks from `index-….js`.

### Mutations (each reverted)
| Mutation | Result |
|---|---|
| OwnerLayout imported statically into routes | V-1 failed |
| customer catch-all `*` route removed | AC-1 failed |
| route error not logged | AC-2 failed |
| app boundary not logging | AC-2 failed |
| *Try again* does nothing | AC-2 failed |

### Browser (dev server, 375 px)
`/menu` — customer tab bar, *Services* current; `/owner/requests` — owner tab bar loaded lazily,
*Requests* current; `/some/old/link` — 404 "This page isn't here" with *Go home*.

`npm run test:rules`: not applicable.

## Verified

| §9 item | Verdict | Evidence |
|---|---|---|
| **AC-1** proved by a named test | ✅ | `AC-1:` ×2 (customer and owner unknown paths), axe clean with landmarks; mutation caught |
| **AC-2** proved by a named test | ✅ | `AC-2:` route error (explains, Try again works, logged) and app boundary (explains, logged); 3 mutations caught |
| **V-1** owner routes lazy-loaded | ✅ | `V-1:` production build: owner chunk exists, entry has no owner code, loads it only via `import()`; mutation caught |
| Standard checks — ui (screens are placeholders; tab bars and 404 are real) | ✅ | Keyboard-reachable links with `min-h-tap`, `aria-current`, landmarks, axe clean; light theme browser check; dark uses tokens (FND-003) |
| Works from a clean clone | ✅ | CI Scaffold tests (fresh clone) on the PR |
| No secrets / personal data | ✅ | gitleaks |
| README/CONTRIBUTING | ✅ | No new command |
| Issue READY at start | ✅ | `🟢 S0 READY FND-005` |
| Branch name, cut from latest `dev` | ✅ | after FND-004 merge |
| Plan before code | ✅ | D-007 |
| AC/V tests titled and failed first | ✅ | above |
| `npm run check` + build pass | ✅ | above |
| No out-of-scope changes | ✅ | stubs listed in Plan |
| Review `Status: Done` | ✅ | this file |
| PR template, `Closes #6`, CI green | ⏳ | at merge |
| `/review-pr` | ⏳ | at review |

## Review fixes (PR #77)

Independent review: no blocking defects (it confirmed by building that `index.html` has no
modulepreload of owner chunks and the entry reaches them only via `__vitePreload(() => import(…), [])`).
Fixed:

| Finding | Fix | Proved by |
|---|---|---|
| Part of V-1 was vacuous (`aria-label":"Owner"` never appears); only the layout chunk was marked | dropped the vacuous check; owner pages also carry `data-area="owner-area"`; test needs ≥ 2 owner chunks and checks `index.html` does not reference any of them | mutation: owner pages imported by customer routes → V-1 fails |
| After a redeploy the old chunk name 404s forever; Try again repeats the failed import | Try again reloads the page when the error is a chunk-load error (`isChunkLoadError`); `main.tsx` reloads once on `vite:preloadError` | new `AC-2: when a lazy chunk cannot be loaded (new deploy), Try again reloads the page`; mutation caught |
| Tab bar under the iPhone home indicator; full width | `pb-safe` (= space-1 + `env(safe-area-inset-bottom)`), `viewport-fit=cover`; bar content inside the `max-w-content` column; content padding includes the safe area | browser check |
| Notes: blank screen + "No HydrateFallback" warning on owner deep link; no way out of a permanent error; owner 404 sent the owner to customer Home | `hydrateFallbackElement: <Skeleton/>` on `/owner`; error panel has *Go home* (owner → `/owner`); owner 404 *Go home* → Today | AC-1 owner test now expects Today |

After the fixes: `npm run check` exit 0 (`Tests 33 passed (33)`), `npm run build` exit 0.

**CI caught one more problem** (Scaffold tests, AC-1 "zero warnings"): the fresh-clone test runs
`npm run build` inside Vitest, which sets `NODE_ENV=test`, so React's development build was bundled
and the entry reached 535 kB → Vite's chunk-size warning (reproduced locally with `NODE_ENV=test`:
`index-….js 534.53 kB` + "Adjust chunk size limit"). The router made the entry big enough to cross
500 kB only now. Fix: `tests/scaffold/helpers.ts` runs commands with a clean environment
(`cleanEnv()`: no `NODE_ENV`, no `VITEST*`), and `lazy-owner.test.ts` builds the same way. This
touches an FND-001 test helper (recorded as a deviation); behaviour of the app is unchanged.
Scaffold suite locally after the fix: `Test Files 5 passed (5)  Tests 9 passed (9)`.

## Deviations
`web-ui/tests/scaffold/helpers.ts` (FND-001's test helper) now runs commands without Vitest's
`NODE_ENV=test` — needed so AC-1's real production build is checked; no app behaviour change.
