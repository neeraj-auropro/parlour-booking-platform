# Implementation review: CX-001 Home page
**Status**: In progress
**Branch**: story/CX-001-home-page  ·  **Issue**: #48  ·  **PR**: —

## Plan

### Approach
- Replace the `Home` placeholder with the prototype `#home` screen, limited to what AC-1 names: a top bar with
  the **parlour name**; the **hero** (area, tagline, "See real free times…", a **hero image**, **Book now** → `/menu`);
  **Call** (`tel:`) and **WhatsApp** (`wa.me`) buttons; an **Hours** card (Mon–Sun, "Closed", the daily break);
  a **Location** card (area and **Get directions** → Google Maps search). Open-now badge, offer, popular services,
  reviews and install banner belong to CX-003, CX-004, CX-002, CX-008 and CX-013.
- Data: `settings/parlour` (`name`, `tagline`, `area`, `whatsapp`, `hours`, `breaks`), already public-read and
  owner-write (ACC-006); read live with `onSnapshot`. Missing or broken fields fall back safely (hours → closed).
- **Speed (AC-1)**: the home screen is in the entry chunk and draws at once; Firebase is loaded with a dynamic
  `import()` after the first paint, so the hero and Book now never wait for it. The name, hours, location and call
  buttons show skeletons until the data arrives (V-1).
- **Hero image**: no Firebase Storage on Spark, so it ships with the app: a small placeholder SVG illustration
  (C-008), sized in CSS so nothing shifts. The real photo replaces this one file.

### Files
| File | Change |
|---|---|
| `web-ui/src/home/homeStore.ts` | `ParlourHome` type, `HomeStore` interface + context, `readHome()` parser, link helpers |
| `web-ui/src/home/firebaseHomeStore.ts` | live `settings/parlour` read |
| `web-ui/src/home/HomePage.tsx` | the screen: loading / empty / error / success |
| `web-ui/src/home/hero.svg` | placeholder hero image |
| `web-ui/src/home/home.test.tsx` | screen tests (AC-1, V-1, states, axe) |
| `web-ui/src/app/routes.tsx` | index route renders `HomePage` |
| `web-ui/tests/rules/home-page.test.ts` | rules tests: everyone reads, only the owner writes the home details |
| `web-ui/e2e/home.spec.ts` | e2e on the emulators: content, 2-second budget, skeleton while data is held back |
| `web-ui/e2e/evidence.spec.ts` | CX-001 screenshots |
| `knowledge/clarification-index.md` | C-048, C-049 (market practice) |

### Data & rules
Reads `settings/parlour` only. No writes, no transactions, no timestamps. No rule change needed (the existing
`allow read: if true` / owner-only write is what the page needs); the rules test pins it for every identity.
The WhatsApp number is the parlour's public business contact (a placeholder), not a customer's personal data.

### Tests
| ID | Test | Level |
|---|---|---|
| AC-1 | `AC-1: shows the parlour name, hero image, Book now, timings, location and call buttons` | screen + e2e |
| AC-1 | `AC-1: everyone can read the parlour's home details; only the owner can change them` | rules |
| AC-1 | `AC-1: usable within 2 seconds on a mid-range phone over 4G` — production build, CPU ×4, 150 ms RTT, 1.6 Mbit/s | e2e (Chromium) |
| V-1 | `V-1: skeletons show while the parlour's details load; Book now is there from the first paint` | screen + e2e |

### States
Loading: hero art and Book now, skeletons for name, hero text, contact, hours, location. Error: "Couldn't load the
parlour's details." + Try again; Book now still works. Empty (no settings yet): name "Parlour", "Hours coming soon",
no call buttons. Success: everything.

### Risks
A 4G budget measured against the Vite dev server would be meaningless, so the speed test builds and serves the
production bundle itself. Firebase creeping into the entry chunk would slow the first paint — the speed test catches it.

### Out of scope
CX-002 (popular services/menu), CX-003 (open-now badge), CX-004 (offer), CX-008 (reviews), CX-013 (install banner);
editing name/tagline/area/WhatsApp in the owner screens (no story asks for it yet — values come from the seed).

### Approval
Approved under the standing approval of 2026-12-04 (D-007). Plan written 2026-12-18.
