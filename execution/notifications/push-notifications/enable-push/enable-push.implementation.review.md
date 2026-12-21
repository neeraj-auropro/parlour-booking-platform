# Implementation review: NTF-003 Turn on notifications
**Status**: Done
**Branch**: story/NTF-003-enable-push  ·  **Issue**: #43  ·  **PR**: —

## Plan

### Approach
- **When (AC-1)**: on her booking status page while the request is **waiting** (status Requested) — right after she
  asks, the moment the reason is obvious — a card (prototype `#booking-status` banner): **Get notified when it's
  confirmed** · "We'll tell you on this phone when the parlour confirms, declines or suggests another time — even when
  the app is closed." · **Turn on** / **Not now**. *Turn on* asks the browser; the result shows ("Notifications are on." /
  "Notifications are off — updates still show in the bell."). Her choice (on / not now / the browser's answer) is
  remembered on this phone, so she is asked **once**; a browser that already allowed or blocked notifications is never
  asked again either.
- **iPhone (AC-2)**: iPhone/iPad Safari not added to the home screen can't get notifications, so instead she sees
  **Get notified on iPhone** with the steps: tap **Share**, then **Add to Home Screen**, then open the app from the home
  screen. **Got it** hides it (remembered). Once she opens the installed app, the normal offer shows.
- **V-1**: the card is an extra on the page. Declining (Not now, or the browser's Block) never hides the bell, the
  booking details, Cancel, or anything else, and never stops a booking.
- **Browser behind an interface**: `PushBackend` — `support()` (`supported` | `ios-browser` | `unsupported`),
  `permission()`, `request()`; the real one uses the standard Notification API and `display-mode: standalone` /
  `navigator.standalone`; tests use a fake.
- **Not here (C-061)**: registering the phone with Firebase Cloud Messaging (a token for the Worker to send to) needs a
  service worker (CX-013, not built yet) and a VAPID key from the real Firebase project (an account — C-009, C-044).
  It belongs with sending (NTF-004). This story is exactly §4: the offer, the choice remembered, the iPhone steps.
- **Test plan (C-062)**: §7 lists "Playwright E2E + Worker unit test" for each item; nothing in this story runs on the
  Worker, so the proofs are unit + e2e (the Worker's tests still run in the suite).

### Files
| File | Change |
|---|---|
| `web-ui/src/push/pushChoice.ts` (new) | pure: what to show (offer / iPhone steps / nothing) from support, permission and the remembered choice; storage helpers |
| `web-ui/src/push/pushBackend.ts` (new) | interface, context, browser implementation |
| `web-ui/src/push/PushOffer.tsx` (new) | the card(s) |
| `web-ui/src/booking/BookingStatus.tsx` | shows `PushOffer` while Requested |
| `knowledge/clarification-index.md` | C-061, C-062 |

### Data & rules
No Firestore data or rules: the choice is a device setting (browser permission is per phone/browser), kept in
`localStorage` key `parlour:push` (cleared with other `parlour:` keys on owner sign-out everywhere, ACC-002).

### Tests (written first, seen failing)
| ID | File | Title | Asserts | Level |
|---|---|---|---|---|
| AC-1 | `src/push/push.test.tsx` | `AC-1: …` | offered with the reason after a request; Turn on asks the browser once and shows the result; remembered (not asked again); a browser that already decided is not asked | unit |
| AC-2 | same | `AC-2: …` | iPhone browser: the Share → Add to Home Screen steps, not the offer; Got it remembered; installed app gets the offer | unit |
| V-1 | same | `V-1: …` | Not now / Block: the card goes, the page (details, Cancel) and the bell stay | unit |
| AC-1, V-1 | `e2e/enable-push.spec.ts` | `AC-1: …`, `V-1: …` | Android 360 px: request → offer → Turn on (permission granted) → "on", reload → not asked; Not now → bell and Cancel still there, not asked again | e2e |
| AC-2 | same | `AC-2: …` | iPhone project (Safari, not installed): the steps show instead of the offer; Got it remembered | e2e |

### States
Offer, asking (button busy), on, off (blocked), iPhone steps, hidden. Errors from the browser count as "off".

### Risks
Asking on every visit (nagging) → remembered-choice tests. Hiding the page or bell on decline → V-1 tests.
Wrong platform detection → unit tests on the pure function with each combination; both e2e phone projects.

### Out of scope
FCM token, service worker, sending pushes (NTF-004); install button/manifest (CX-013); a notification settings screen
(prototype `#notifications`).

### Approval
Approved under the standing approval of 2026-12-04 (D-007). Plan written 2026-12-21.

## Built
- `src/push/pushBackend.ts`: `PushBackend` (support / permission / request), `supportFor` (iPhone/iPad Safari not
  installed → `ios-browser`; iPadOS detected by Mac UA + touch), browser implementation (Notification API,
  `display-mode: standalone` / `navigator.standalone`; any browser error counts as "off").
- `src/push/pushChoice.ts`: `pushOffer` (offer / ios-install / none), the remembered choice in `parlour:push`.
  (Named apart from `PushOffer.tsx`: Windows file names ignore case.)
- `src/push/PushOffer.tsx`: the offer card (Turn on / Not now; on / off result), the iPhone steps card (Got it).
- `BookingStatus.tsx`: `<PushOffer />` while the booking is Requested.
- `knowledge/clarification-index.md`: C-061, C-062.

## Review fixes (independent review: nothing must-fix)
- Copy no longer promises pushes that need NTF-004: "Allow notifications so this phone can alert you when…";
  result "Notifications allowed on this phone. Updates also show in the bell." C-061 now tells NTF-004 to register
  silently where permission is already granted.
- A browser prompt left open no longer traps her: Not now stays usable while asking; a late answer is ignored (test).
- Old callback-style Safari and throwing browsers: `requestPermission()` listens to both forms, errors = off (test).
- Focus: the result message takes focus (read out); closing the card returns focus to the page heading (tests).
- V-1 unit test now asserts the bell link itself (guest session + bell store), not just the header.
- iPhone step 1 reads "Tap Share (the square with an arrow) in your browser." (Chrome/Firefox on iPhone too).
- Not changed: "Not now" is remembered for good on that phone (C-061: asked once); a later "turn on from the bell"
  would be a new story. The prototype's small ghost button inside the banner became two normal buttons (tap size).
