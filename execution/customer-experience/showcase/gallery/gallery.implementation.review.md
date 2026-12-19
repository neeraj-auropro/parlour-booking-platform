# Implementation review: CX-005 Photo gallery
**Status**: In progress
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
