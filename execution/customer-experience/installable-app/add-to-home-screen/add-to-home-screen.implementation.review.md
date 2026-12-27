# Implementation review: CX-013 Add to home screen
**Status**: In progress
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
