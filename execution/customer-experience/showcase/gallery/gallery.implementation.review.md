# Implementation review: CX-005 Photo gallery
**Status**: Done
**Branch**: story/CX-005-gallery  ·  **Issue**: #52  ·  **PR**: —

## Plan

### Approach
- **Photos live in the repo (D-002).** No Firebase Storage (Blaze) and no Firestore data: the gallery is a static,
  build-time list. A developer tool, `tools/gallery.py` (Pillow), reads the originals from a git-ignored folder
  (`web-ui/gallery-originals/`) and a committed list of captions and categories (`web-ui/gallery/photos.json`), and
  writes, for each photo:
  - WebP files at 360, 720, 1080 and 1600 px wide (never wider than the original), quality 72, metadata stripped,
    named with a content hash so they can be cached forever: `web-ui/public/gallery/<id>-<width>-<hash>.webp`;
  - a tiny 16 px blurred preview, inlined as a data URI, shown at once while the real image loads;
  - the generated manifest `web-ui/src/gallery/photos.generated.json` (id, alt, category, width, height, preview,
    files). The originals are never committed or served (V-1).
  Until the owner sends real photos (C-008), the tool's `samples` command draws 12 abstract placeholder pictures
  (soft gradients, no people, no text) as large originals, so the pipeline is proved on multi-megabyte input.
- **Screen** (prototype `#gallery`; C-055, market practice): title "Gallery", chips **All** + each category present
  (prototype shows *All / Bridal*; the *Before / after* chip comes with CX-006, the reviews with CX-008), then a
  2-column grid of square tiles (`object-fit: cover`), photo order as in the list.
- **Progressive loading (AC-1)**: each tile reserves its square at once (no layout shift) and shows the blurred
  preview; the real image (`srcset` of the WebP widths, `sizes` = half the content width) fades in when decoded
  (no fade with reduced motion). Tiles after the first 4 load lazily (`loading="lazy"`). A photo that fails shows
  "Couldn't load" with *Try again* on that tile only.
- **Full screen (AC-1)**: tapping a tile opens a full-screen viewer (modal, `role="dialog"`, "Photo 3 of 12", caption
  as alt text): the photo fills the screen (`object-fit: contain`, `sizes="100vw"`), preview first, then sharp.
  **Swipe** left/right moves to the next/previous photo (pointer events, follows the finger, snaps on release when
  moved more than 15 % of the width or flicked); arrow keys and visible ‹ › buttons do the same; it stops at the first
  and last photo (no wrap-around, like Google Photos/Instagram). Escape or the × button closes it and focus goes to the tile of the photo she was viewing. While open, the
  page behind is inert and does not scroll. Neighbouring photos are preloaded so a swipe never shows a blank.
- **Route** `/gallery` in its own lazy chunk (customer layout). The link to it from the home page belongs to the home
  page (CX-001, PR #116 still open); if CX-001 is merged before this PR, a "Gallery" link is added there as in the
  prototype home (`What customers say … Gallery`), otherwise it is recorded for CX-001/CX-008 (C-056).

### Files
| File | Change |
|---|---|
| `tools/gallery.py` (new), `tools/run.py` | `python tools/run.py gallery` (build) and `gallery-samples` (placeholder originals) |
| `web-ui/gallery/photos.json` (new) | the committed list: file, alt text, category (placeholders, C-008) |
| `web-ui/public/gallery/*.webp` (new, generated) | the served sizes |
| `web-ui/src/gallery/photos.generated.json` (new, generated) | manifest |
| `web-ui/src/gallery/photos.ts` (new) | typed access, `srcSet()`, categories |
| `web-ui/src/gallery/GalleryPage.tsx`, `PhotoTile.tsx`, `PhotoViewer.tsx`, `useSwipe.ts` (new) | screen, tile, viewer |
| `web-ui/src/app/routes.tsx` | `/gallery` |
| `web-ui/src/styles/index.css` | `viewer` utility: darkest token background in both themes (tokens only) |
| `.gitignore` | `web-ui/gallery-originals/` |
| tests (below), `knowledge/clarification-index.md` (C-054…C-056) | |

### Data & rules
None. No Firestore collection, no rule change, no personal data (photos are of work, captions are generic). The
story's test plan lists "Rules test (emulator)" for AC-1 and V-1 because the story is tagged *data*; with D-002 the
data is files in the repo, so there is nothing for a rules test to prove. AC-1 and V-1 are proved by unit tests on
the real files and Playwright on the running app instead (C-054, technical). The Firestore default-deny rules test
stays green.

### Tests (written first, seen failing)
| ID | File | Title starts with | Asserts | Level |
|---|---|---|---|---|
| AC-1 | `src/gallery/gallery.test.tsx` | `AC-1:` | grid of all photos with alt text; tile shows preview, image hidden until loaded, then shown; lazy after the first 4; chips filter; tap opens viewer "Photo n of N"; swipe (pointer) left/right, arrows, buttons, stops at ends; Escape closes, focus back; error tile with Try again; empty state | unit |
| AC-1 | `e2e/gallery.spec.ts` | `AC-1:` | at 360 px Android and iPhone: images held back by the network → previews visible, no layout shift when they arrive; tap → full screen fills the viewport; swipe with the pointer → next photo, back → previous; Escape closes; axe clean | e2e |
| V-1 | `tests/unit/gallery-files.test.ts` | `V-1:` | every manifest file exists, is WebP, is the width it claims (≤ 1600 px), within budget (360 px ≤ 45 KB, any ≤ 300 KB); nothing else in `public/gallery`; no originals (JPEG/PNG) anywhere in `public/` | unit |
| V-1 | `src/gallery/gallery.test.tsx` | `V-1:` | tiles and viewer use `srcset` of the WebP sizes with the right `sizes`, never one fixed big file | unit |
| V-1 | `e2e/gallery.spec.ts` | `V-1:` | on the phone, each grid image downloaded is ≤ 2× its shown size × device pixel ratio and ≤ 100 KB; the full-screen image ≤ 300 KB; total for the screen ≤ 1 MB | e2e |

### States
Loading: route chunk → skeleton (layout fallback); each tile → blurred preview. Empty: "Photos coming soon" with a
link to the menu. Error: per-tile "Couldn't load" + *Try again*. Success: grid and viewer.

### Risks
- Swipe on real iPhone Safari: pointer events with `touch-action: pan-y` on the viewer; e2e drives the pointer in
  WebKit and Chromium; a real-device check is part of the tier release pass.
- Big originals slipping in: V-1 file test fails on any JPEG/PNG or over-budget file in `public/`.
- Layout shift: tiles have fixed aspect ratio before any image arrives; e2e measures layout shift.

### Out of scope
Before/after slider (CX-006), reviews (CX-007/CX-008), owner uploads (future, D-002), pinch-zoom.

### Approval
Approved under standing approval D-007 (2026-12-04; standing approval for stories), 2026-12-19.

## Built
| Commit | What |
|---|---|
| `a902306` | Tests first (component, real-file budget, Playwright), then `tools/gallery.py` + 12 placeholder photos as WebP sizes, `/gallery` grid, tile, viewer, swipe, `useModal`/`trapTab` moved from `Dialog.tsx` to `ui/modal.ts` (Dialog behaviour unchanged; its tests pass), C-054…C-056 |
| follow-up | Fixes found by the e2e run: keys heard on the whole document (after a touch swipe focus is not in the viewer); focus returns to the tile of the photo she was viewing (Safari does not focus a tapped button). Screenshots. Merge of `origin/dev` (CX-009) |
| review fixes | Independent review (see PR): ‹ › taps were swallowed by pointer capture on real phones (MUST) — a press starting on a button is no longer captured; `aria-disabled` at the ends keeps focus; each photo announced (`aria-live`); pinch-zoom allowed; Back closes the viewer (C-058); Alt/Ctrl/Cmd+arrows left to the browser; safe-area padding; full-screen load error message; no iPhone long-press menu; tool converts to sRGB, flattens transparency on white, never writes EXIF/XMP/ICC; file test checks for metadata chunks |

## Proved
Red first (stub `Gallery` returning null, real files absent):
```
tests/unit/gallery-files.test.ts   4 failed (ENOENT photos.generated.json)
src/gallery/gallery.test.tsx       19 failed | 2 passed (21)   (the 2: "one category → no chips", "grid has no axe violations" — trivially true for an empty render)
```
Mutation checks (each reverted after):
| Mutation | Caught by |
|---|---|
| swipe direction reversed | `AC-1: swiping left shows the next photo…` |
| any drag moves (no threshold) | `AC-1: a small drag does not change the photo` |
| `srcset` only the largest file | 3 × `V-1:` component tests |
| every tile eager | `AC-1: the first four photos load at once…` |
| no fade-in | `AC-1: loads progressively…` |
| no neighbour preloading | `AC-1: the next and previous photos are already loading…` |
| a 3000 px JPEG dropped into `public/gallery` | `V-1: nothing else is served … no camera original` |
| tiles `sizes="1600px"` (e2e, both phones) | `V-1: the phone downloads…` — "Expected ≤ 829.5 / ≤ 1038, Received 1600" |
| press on ‹ › captured | `AC-1: a press on ‹ or › is not captured by the swipe…` |

Image tool: `python tools/run.py gallery` on the 12 samples (originals ≈ 1.4 MB JPEG, 3000×4000) → 360 px 0–2 KB, 720 px 2–5 KB, 1080 px 3–9 KB, 1600 px 6–17 KB; a rebuild reproduces the committed files byte for byte (no git diff). sRGB/alpha/metadata paths checked on synthetic images (transparent → white; embedded ICC → converted, no `ICCP`/`EXIF` chunk written).

Gallery e2e (`npx playwright test e2e/gallery.spec.ts --repeat-each 2`, emulators): `8 passed`.
Full local suite before push (merged with `origin/dev` ba437a4, 2026-12-19 16:22):
```
npm run check      Test Files 40 passed (40) · Tests 356 passed (356)   (lint, prettier, tsc, vitest)
npm run build      ✓ built
npm run test:rules Test Files 36 passed (36) · Tests 114 passed (114)
npm run test:e2e   127 passed · 80 skipped (evidence, opt-in) · 5 failed — all [iphone], none in the gallery:
                   hide-service AC-1, packages AC-1 + V-1, profile AC-1 (timeouts in the 13-minute run),
                   owner-sign-in AC-1 ("Send failed since rewinding of the data stream failed")
generate           no diff · lint-plan passed · test-tools OK
```
Re-run of those four specs alone on this branch (`--project iphone`): `7 passed, 1 failed` — only owner-sign-in AC-1, the
known Windows-WebKit-only failure (reproduced on `origin/dev` without any story's change by the NTF-001 session; passes on
CI Linux). The others are timing flakes of Playwright-WebKit on Windows under the long run; they do not touch the gallery.

## Verified
| §9 item | Verdict | Evidence |
|---|---|---|
| AC-1 proved by a named test | ✅ | `e2e/gallery.spec.ts` "AC-1: photos load progressively, open full-screen on tap and can be swiped" (Android 360 px + iPhone): images held back → previews shown, no box moves when they arrive, layout shift < 0.01 (Chromium); tap → viewer fills the width; mouse swipe left/right; ‹ › taps; real CDP touch swipe on Android; Back; Escape + focus. 25 component tests `AC-1:` |
| V-1 compressed, sized for the screen | ✅ | `tests/unit/gallery-files.test.ts` (5 × `V-1:` on the real files: WebP, true widths ≤ 1600, 360 px ≤ 45 KB, any ≤ 300 KB, no metadata, nothing else / no JPEG or > 300 KB in `public/`); e2e `V-1:` (grid file ≤ 2 × shown × DPR and ≤ 100 KB; full screen ≤ 300 KB) |
| Matches the prototype screen | ✅ | `#gallery`: title, chips, 2-column square grid (`grid2`/`.photo`); reviews and the before/after chip are CX-008/CX-006 (C-055). Screenshots `screenshots/*-{1-loading,2-grid-with-error,3-bridal,4-full-screen}.webp` |
| Loading, empty, error, success states | ✅ | loading = blurred previews (`1-loading`); error = tile "Couldn't load" + Try again (`2-grid-with-error`) and viewer "Couldn't load this photo."; empty = "Photos coming soon" + See services (component test); success = grid and viewer |
| 360 px Android Chrome and iPhone Safari | ✅ | both Playwright projects pass the gallery spec; screenshots for both |
| No console errors; no layout shift | ✅ | fixed squares before load, e2e box comparison + layout-shift < 0.01; no console errors from the gallery in the runs (the Vite `HydrateFallback` warning is the app shell's, pre-existing) |
| Keyboard; accessible names; focus visible | ✅ | tiles are buttons "Open <alt>"; viewer: Close, Previous/Next photo, arrows, Escape, Tab trapped, focus returned to the photo; axe clean on grid and viewer (component tests); global `:focus-visible` outline |
| Reduced motion; contrast AA light/dark | ✅ | fades and slides use `--motion` (0 ms with reduced motion); viewer uses the ink/bg token pair (AA proved by FND-003 V-2) in both themes; screenshots in light and dark |
| Firestore rules updated in the same PR | n/a | no Firestore data (D-002, C-054) |
| Rules tests for the five identities | n/a | as above; full rules suite still passes |
| Transactions | n/a | no state changes |
| Server timestamps | n/a | no writes |
| No personal data public | ✅ | placeholder abstract pictures and generic captions; tool strips metadata; originals git-ignored; real photos need the customer's consent (tool docstring, C-055) |
| Issue READY when work started | ✅ | `check-story-dependencies.py --story CX-005` → `🟢 S4 READY CX-005 gallery` |
| Branch name, cut from latest dev | ✅ | `story/CX-005-gallery` from `origin/dev` 770296c; `origin/dev` (CX-009) merged in and re-tested |
| Plan written and approved before coding | ✅ | Plan above, approved under D-007 |
| Every AC/V has a test seen failing | ✅ | Proved → red run |
| `npm run check` + build pass locally, rules tests | ✅ | Full suite below |
| No changes outside scope | ✅ | Dialog helpers moved (no behaviour change) so the viewer can share them; decisions C-054…C-058 |
| Review complete, Status Done | ✅ | this file |
| PR template, Closes #52, CI green | see PR | |
| Reviewed with /review-pr | see PR | |

## Deviations
C-054 (no rules test: no Firestore data), C-055 and C-058 (market-practice behaviour), C-056 (home link open, for CX-001/CX-008).

## Stubbed
Photos are 12 abstract placeholders (C-008) until the owner sends real ones (`python tools/run.py gallery`). No link to `/gallery` from the home page yet (C-056).
