# Implementation review: CX-006 Before and after slider
**Status**: In progress
**Branch**: story/CX-006-before-after  ·  **Issue**: #53  ·  **PR**: —

## Plan

### Approach
- **Pairs are files in the repo, like the gallery (D-002, C-054).** `web-ui/gallery/photos.json` gains a `pairs` list
  (`id`, `before` file, `after` file, `alt`, `category`). `tools/gallery.py build` makes both pictures the same size
  (the *after* is centre-cropped to the *before*'s shape and scaled to its size, so the two line up), then writes both
  through the same pipeline as gallery photos: WebP 360/720/1080/1600, sRGB, no metadata, 16 px preview. The manifest
  gets `pairs: [{ id, alt, category, width, height, before: {preview, files}, after: {preview, files} }]`.
  `gallery-samples` adds 3 placeholder pairs (the *before* is a duller, flatter copy of an abstract *after*, C-008).
- **Where (prototype `#gallery`, C-059 market practice)**: the gallery's chips gain **Before / after** (shown when
  there are pairs). *All* shows the photo grid, then a "Before & after" section with the pairs; a category shows its
  photos and its pairs; *Before / after* shows only the pairs. Each pair is a full-width card.
- **The slider (AC-1)**: the *after* photo fills the card; the *before* photo lies on top, clipped to the left of the
  handle (`clip-path: inset(0 X% 0 0)`); "Before" and "After" labels in the corners. The handle is a vertical line with
  a round grip, `role="slider"` (0–100, starts at 50, `aria-valuetext` "40% before", named "Before and after: <alt>").
  - **Finger/mouse**: pressing anywhere on the photo moves the handle there and drags it (pointer events with capture);
    the position is the pointer's x over the card's width, clamped 0–100; no transition while dragging, so the line is
    always under the finger. `touch-action: pan-y` keeps vertical page scrolling.
  - **Keyboard**: ← ↓ −5, → ↑ +5, Page Down/Up −/+ 10, Home 0, End 100 (WAI-ARIA slider pattern); handled keys do not
    scroll the page. Focus ring on the grip.
  - Pictures reserve their space (aspect ratio) and fade in over the preview; if either fails: "Couldn't load" + Try
    again on that card.

### Files
| File | Change |
|---|---|
| `tools/gallery.py` | pairs: same-size crop, shared WebP pipeline, sample pairs |
| `web-ui/gallery/photos.json`, `web-ui/public/gallery/pair-*.webp`, `web-ui/src/gallery/photos.generated.json` | 3 placeholder pairs |
| `web-ui/src/gallery/photos.ts` | `Pair` type, `PAIRS`; `srcSet`/`fallbackSrc` take any served picture |
| `web-ui/src/gallery/BeforeAfter.tsx` (new) | the comparison card and slider |
| `web-ui/src/gallery/Gallery.tsx`, `GalleryPage.tsx` | the *Before / after* chip and section |
| `web-ui/tests/unit/gallery-files.test.ts` | the CX-005 V-1 file checks also cover pair files (same size, budget, no metadata) |
| tests (below), `knowledge/clarification-index.md` (C-059, C-060) | |

### Data & rules
None: no Firestore data (C-054 applies: §7's "Rules test" level has nothing to prove; recorded as C-060).

### Tests (written first, seen failing)
| ID | File | Title starts with | Asserts | Level |
|---|---|---|---|---|
| AC-1 | `src/gallery/beforeAfter.test.tsx` | `AC-1:` | slider role/name/value 50; press + moves: value, clip and handle follow every move exactly, clamped at the edges, stop after release; no transition while dragging; other pointers ignored; keys ← → ↑ ↓ PgUp PgDn Home End with the page not scrolled; error + Try again; axe | unit |
| AC-1 | `src/gallery/gallery.test.tsx` | `AC-1:` | *Before / after* chip shows only pairs; *All* shows the grid and the section; a category shows its pairs | unit |
| AC-1 | `e2e/before-after.spec.ts` | `AC-1:` | at 360 px Android + iPhone: mouse drag in steps — after every step the handle is under the pointer (±2 px) and the clip edge with it; a real touch drag on Android; Tab to the handle, → and End move it; no transition during the drag | e2e |
| (CX-005 V-1) | `tests/unit/gallery-files.test.ts` | `V-1:` | pair files: WebP, true widths, budgets, no metadata, *before* and *after* the same size | unit |

### States
Loading: previews and reserved space; error: per card; empty: no chip and no section when there are no pairs;
success: the slider.

### Risks
- Vertical scrolling vs dragging on phones: `touch-action: pan-y`; e2e drags with touch on Android.
- Misaligned pairs: the tool forces both to the same size; file test checks it.

### Out of scope
Owner uploads (future, D-002); pairs in the full-screen viewer; reviews (CX-007/CX-008).

### Approval
Approved under standing approval D-007, 2026-12-21.
