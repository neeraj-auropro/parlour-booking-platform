# Implementation review: CX-013 Add to home screen
**Status**: Done
**Branch**: story/CX-013-add-to-home-screen  ·  **Issue**: #60  ·  **PR**: —

## Plan

### Approach
- **Installable (AC-1):**
  - `public/manifest.webmanifest`: name and short name (placeholder "Parlour", C-008), `start_url` and
    `scope` "/", `display: standalone` (full screen, no browser bar), `background_color` = `--bg` and
    `theme_color` = `--primary`. Android builds the splash screen from these and the icon.
  - PNG icons 192 and 512, a 512 maskable, and a 180 Apple touch icon. They are rendered by
    `scripts/make-icons.mjs` (Playwright, already a dev dependency) from one placeholder SVG mark in the brand
    colours, and committed.
  - `index.html` links the manifest and the Apple icon and sets the Apple web-app tags.
- **Service worker (`public/sw.js`, hand-written, no new dependency):**
  - Pages are network-first, falling back to the cached app shell.
  - `/assets/*` (hashed, immutable) are cache-first, stored as they load. Other requests pass through untouched,
    including all Firebase/Firestore calls, which are never cached.
  - Old caches are deleted on activate.
  - It is registered in production builds only, so the dev server and its e2e are unaffected.
- **Install button:**
  - A banner at the end of the home page, as in prototype `#home`: "Add to home screen — open this app like any
    other. [Install]".
  - On Android/Chrome, the `beforeinstallprompt` event is captured at startup (in `main.tsx`, before React, so it
    isn't missed). Install shows the browser's own install dialog. The banner is hidden once installed, or when
    the browser offers no install.
  - On iPhone/iPad Safari (not already on the home screen, using NTF-003's `supportFor` detection), Install opens
    help with the Share → Add to Home Screen steps (AC-2).
  - The banner never shows inside the installed app. "Not now" is remembered on that phone for 14 days (C-069).
- **Offline (V-1):** the customer layout shows "You're offline. Booking needs internet — you can still look
  around." while the phone is offline. It is driven by `navigator.onLine` and the online/offline events.

### Files
| File | Change |
|---|---|
| `web-ui/public/manifest.webmanifest`, `web-ui/public/icons/*` | manifest and icons |
| `web-ui/scripts/make-icons.mjs`, `web-ui/scripts/icon.svg` | renders the icons (re-run when the real logo arrives) |
| `web-ui/public/sw.js` | the service worker |
| `web-ui/index.html` | manifest and Apple tags |
| `web-ui/src/main.tsx` | registers the service worker (production) and captures `beforeinstallprompt` |
| `web-ui/src/install/*` | install state, `InstallBanner`, `OfflineNotice`, tests |
| `web-ui/src/home/HomePage.tsx`, `web-ui/src/app/CustomerLayout.tsx` | banner on home; offline notice |
| `web-ui/tests/unit/pwa.test.ts` | manifest, icon sizes, colours equal the tokens, index.html links |
| `web-ui/e2e/install.spec.ts` | production build (Android project): installable (no installability errors), worker controls the page, offline reload shows the shell and the notice |
| `web-ui/e2e/install-help.spec.ts` | iPhone: the Share → Add to Home Screen steps; Android dev server: no banner without an install offer |

### Tests
| ID | Test | Level |
|---|---|---|
| AC-1 | `AC-1: Install opens the browser's install dialog; the banner goes once installed` | component |
| AC-1 | `AC-1: the manifest makes a full-screen app with the parlour icon and a splash screen` | unit (scripted check) |
| AC-1 | `AC-1: the production build is installable on Android Chrome (no installability errors)` | e2e (CI) |
| AC-2 | `AC-2: on iPhone Safari, Install shows the Share → Add to Home Screen steps` | component + e2e |
| V-1 | `V-1: offline, the app shell opens and says booking needs internet` | component + e2e (production build, offline reload) |

### States
Banner: shown (install offered, or iPhone browser), hidden (installed, standalone, no offer, or "Not now" within
14 days). Offline notice: shown only while offline.

### Data and rules
None. The service worker never caches Firestore or Auth traffic.

### Out of scope
Push notification registration (FCM; C-061 assigns it to NTF-004, which needs the real project's keys). Offline
booking.

### Approval
Approved under the standing approval of 2026-12-04 (D-007). Plan written 2026-12-27.

## Review fixes (independent review: 1 must-fix, 5 should-fix, all handled)
1. **Must-fix: one visit was not enough to open offline.** Only `/` was cached on install, and the first visit's
   scripts loaded before the worker existed, so an app installed straight from a QR scan opened offline to a white
   screen. Now the worker is a template (`web-ui/sw/sw.js`). The build (`sw/build.ts`, a Vite plugin) writes every
   built file into it, and it caches them all on install, so screens never opened (lazy chunks) work offline too.
   Its cache name is a hash of the file list, so each deploy installs a new worker and deletes the old cache (no
   growth). New e2e: after **one** visit (no warm-up reload), offline, the app opens with the message and the
   never-opened Services screen loads its own code. The previous e2e reloaded first, which hid the bug.
2. **Firebase's pages are never stored as the shell.** `/__/` (e.g. `/__/auth/handler`, if the auth domain ever
   becomes this site) and `/sw.js` pass through. Only a complete HTML page (200, `text/html`) replaces the cached
   shell, and partial (206) responses are never stored.
3. **The iPhone steps match current iOS.** "Tap Share (the square with an arrow). On newer iPhones it's in the
   ••• menu." In Chrome, Firefox, Edge or an in-app browser on iPhone, the steps start with "Open this page in
   Safari first".
4. **The offline notice is announced:** an `aria-live="polite"` region is always in the page (empty while online).
   It is not `role="status"`, which would clash with each screen's own status messages. The test finds it by test id
   rather than an `aria-label` that would replace the spoken text.
5. **The owner screens show the offline notice too** (C-069 says every screen).
6. **No unbounded cache** (see 1).
- Nits done: no orientation lock (tablets and landscape); manifest `id: "/"`; a refused install dialog is handled.
  Not done: an iOS splash image (`apple-touch-startup-image`; AC-1's splash is Android, which builds it from the
  manifest).
- Mutation note: dropping `installed: true` on `appinstalled` changes nothing on Android, where the cleared offer
  already hides the banner, and the event never fires on iPhone. It is defensive and kept.
- Data note: on install the worker downloads every built file once, about 1 MB, including the owner screens. This
  is the usual cost of a precached installable app; Workbox does the same by default.

## Offline bug found while verifying (fixed)
The first "offline after one visit" e2e still showed a blank page, although all 50 files were cached. The cache
lookups didn't match because the server sends `Vary: Origin`. The page's module scripts are requested with
`crossorigin` (so they carry an `Origin` header), while the precache stored them without one. Firebase Hosting also
varies its responses, so the live app would have had the same bug. Both lookups now use `ignoreVary: true` (the
files are immutable and hashed, so matching by URL is right). A unit test pins this, and the e2e passes.

## Built
- `public/manifest.webmanifest` (id "/", name and short name "Parlour", start URL and scope "/", standalone,
  brand background and theme colours, 192 / 512 / maskable 512 icons). Icons in `public/icons/` are rendered by
  `scripts/make-icons.mjs` from `scripts/icon.svg`. `index.html` has the manifest link, the Apple touch icon and the
  mobile web-app tags.
- `sw/sw.js` (template) and `sw/build.ts` (Vite plugin): `/sw.js` lists every built file and caches them all on
  install. Pages are network-first, falling back to the shell. Each deploy gets a fresh cache, and old caches are
  deleted. Firebase pages and other origins are never cached. It is registered in production only (`main.tsx`).
- `src/install/`: Chrome's install offer is captured at startup. `InstallBanner` on the home page: Install replays
  Chrome's dialog, or shows the iPhone steps (with "open in Safari first" in other iPhone browsers). "Not now" is
  remembered for 14 days. `OfflineNotice` (an always-present `aria-live` region) is in the customer and owner
  layouts.

## Proved
| ID | Test | Result |
|---|---|---|
| AC-1 | component `install.test.tsx`: Install replays Chrome's offer; the banner goes when installed (also from Chrome's menu); none inside the installed app. Scripted check `tests/unit/pwa.test.ts`: manifest, icon sizes, colours equal the tokens, index.html tags. e2e `install.spec.ts` (production build, Android): `Page.getAppManifest` reports no errors and `Page.getInstallabilityErrors` reports none. e2e `install-help.spec.ts`: Chrome's offer replayed by Install | pass |
| AC-2 | component: iPhone Safari steps; other iPhone browsers start with Safari. e2e `install-help.spec.ts` (iPhone project): the steps appear | pass |
| V-1 | component: the offline notice comes and goes with the connection, also on owner screens. Unit: the worker lists every built file, versions its cache, never caches Firebase pages, ignores Vary. e2e `install.spec.ts`: after **one** visit, offline, the app opens with Book now and the message, and a never-opened screen (Services) loads its own code | pass |

**Seen failing first:**
- 7 of the 8 component and unit tests failed (the 8th, "no banner inside the installed app", passed only
  because no banner existed yet; its mutation fails it now).
- The new e2e failed on plain `dev` (5 of 6; the Android half of the iPhone test checks for no banner, which plain
  `dev` also has).
- The first offline e2e failed until the Vary fix.

**Mutations** (each failed a test, apart from the equivalent one noted above):
- the banner shows inside the installed app;
- `preventDefault` is removed;
- "Not now" lasts forever;
- the iPhone help never opens;
- the offline notice never shows;
- the old closing rule.

## Verified
| Item | Verdict | Evidence |
|---|---|---|
| AC-1, AC-2, V-1 | ✅ | tests above |
| ui: prototype | ✅ | `screenshots/*-1-banner.png` (prototype `#home` banner at the end of home), `*-2-iphone-steps.png`, `*-3-offline.png`, light and dark |
| ui: states | ✅ | banner shown / hidden (installed, standalone, no offer, Not now); help sheet; offline / online |
| ui: 360 px Android and iPhone | ✅ | e2e on both projects |
| ui: console, layout shift | ✅ | the banner is at the end of the page; the notice reserves no space while online (an empty live region) |
| ui: keyboard and names | ✅ | native buttons; the sheet uses the UI kit's dialog (focus trap, Escape); axe is clean |
| ui: motion, contrast | ✅ | no animation; info and warning token pairs (FND-003 contrast test) |
| data | ✅ | n/a — no Firestore reads or writes. The worker never caches Firebase traffic |
| process | ✅ | READY at start; branch from `dev`; plan first. Full suite (whole run under the lock) on `1822d2b`: `npm run check` 443, build, generate, `lint-plan`, `test-tools`, rules 127, e2e 164 passed. Four iPhone failures in other specs: three passed alone, the fourth is the known owner-sign-in WebKit issue |

## Deviations
- C-069 (market practice). Total precache about 1 MB (noted above).
