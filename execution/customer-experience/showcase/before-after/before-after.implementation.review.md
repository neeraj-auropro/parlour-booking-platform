# Implementation review: CX-006 Before and after slider
**Status**: Done
**Branch**: story/CX-006-before-after  ·  **Issue**: #53  ·  **PR**: #143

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

## Built
| Commit | What |
|---|---|
| `dc13c3d` | Tests first; `tools/gallery.py` pairs (after cropped to the before's shape and size; shared WebP pipeline), 3 placeholder pairs, `BeforeAfter` slider, gallery *Before / after* chip and section, C-059/C-060 |
| `0b626cb` | Independent review fixes (below) and the CX-006 screenshot scenario |

### Review fixes (independent reviewer agent, full diff)
| # | Severity | Finding | Fix |
|---|---|---|---|
| 1 | MUST | A vertical page scroll starting on a photo moved the handle (it jumped on `pointerdown`, before the browser decided it was a scroll) | A finger drags only after moving > 8 px sideways (more than up/down); a vertical move abandons; a plain tap still moves the handle; mouse and pen keep the immediate jump. Tests: unit (touch scroll, sideways drag, tap) + e2e real CDP vertical swipe (page scrolls, value stays 50) and a touch tap on both phones |
| 2 | SHOULD | At 0 %/100 % the grip and its focus ring were cut in half by the card's `overflow-hidden` | The line marks the exact edge; the grip follows it but is clamped inside the card (`clamp(tap/2 + space-2, pos, 100% − …)`). Tests: unit (style) + e2e (grip inside the card at End) |
| 3 | SHOULD | Blurred previews stayed painted under the loaded photos, re-rastered on every drag move | Previews removed once both photos have loaded; the card's size is read once per press, not on every move |
| 4 | SHOULD | Tests did not cover the gestures that matter on phones | Added the vertical-swipe and touch-tap e2e tests (above). iPhone touch **drag** is covered by WebKit touch tap + mouse drag only; a real-iPhone drag check is part of the tier release pass |
| 5 | SHOULD | The fade-in counted load events, so one side loading twice showed a blank side | Tracked per side (`Set<'before' \| 'after'>`). Test: a double load of one side keeps it hidden |
| 6 | NIT | Pressing the grip off-centre made the handle jump by up to half the grip | Offset kept when the press is on the grip. Test |
| 7 | NIT | No `lostpointercapture` handling | Clears the press. Test |
| 8 | NIT | The 4 px line sat 1 px right of the true edge | Centred with `-translate-x-1/2` |
| 9 | NIT | `gallery-samples` could add placeholder pairs next to real photos; silent upscale/crop | Samples added only to the sample list; warnings for different shapes or a smaller *after* |
| 10 | NIT | Derived `<id>-before/-after` names not in the duplicate check | Included |

### Found by the first e2e run
| Finding | Fix |
|---|---|
| On Android Chrome a finger drag stopped after its first sideways move: a touch press is implicitly captured by the photo under the finger, and when the card took the pointer that photo's `lostpointercapture` bubbled up to the card and ended the press (a mouse has no implicit capture, so only touch broke) | A lost capture ends the press only when the card itself lost it. Unit test "AC-1: a finger drag keeps going when the photo under the finger hands its capture to the card" (failed first: value 35, not 50 then 70); e2e CDP touch drag. The e2e position checks now give each move up to 1 s to land (browsers deliver pointer moves on the next frame) |
| Second independent review (changes since `0b626cb`): no MUST/SHOULD; NIT — the polls allowed 5 s per step | Capped at 1 s, so a sluggish handle still fails |

## Proved
Red first (stub `BeforeAfter` returning null, no pairs in the manifest):
```
19 failed | 30 passed (49)   — every new CX-006 test failed except "with no pairs there is no chip or section"
                                (trivially true before the change); the CX-005 file tests failed on the missing `pairs`
```
Mutation checks (each reverted):
| Mutation | Caught by |
|---|---|
| handle snaps to 10 % steps | `AC-1: pressing on the photo … follows every move of the finger exactly` |
| drag never ends on lift | same |
| no clamping | `AC-1: it stops at the edges`, keyboard test |
| handled keys also scroll | `AC-1: the keys it uses do not also scroll the page` |
| Page Up/Down step 5 | keyboard test |
| clip does not follow | follow test, keyboard test |
| clip layer animates | `AC-1: nothing animates behind the finger` |
| a second finger moves it | `AC-1: a second finger or a right-click does not move it` |
| a category ignores pairs | `AC-1: a category shows its photos and its comparisons` |
| a finger moves the handle at once (pre-fix behaviour) | touch scroll test, sideways-drag test |
| grip press jumps | grip offset test |
| lost capture ignored | lost-capture test |
| one side loaded counts as ready | fade-in test |
| tap does nothing | sideways-drag/tap test |

Image tool: 3 pairs (3000×3750 before, 3000×4000 after → cropped to 3000×3750), 1–15 KB per file; the 12 CX-005 photo files
are byte-for-byte unchanged; a rebuild reproduces everything (no git diff).

## Full suite (merged with origin/dev incl. #140; parallel slot, `PARLOUR_PORT_BASE=auto` → 20760, 27 Dec)
```
npm run check      Test Files 56 passed (56) · Tests 489 passed (489)
npm run build      ✓ built
npm run test:rules Test Files 45 passed (45) · Tests 133 passed (133)
npm run test:e2e   180 passed · 95 skipped (evidence, opt-in) · 4 failed, all [iphone], none touched by this story:
                   double-booking AC-1, guest-details AC-1, owner-sign-in AC-1 (the known Windows-WebKit "rewinding of the
                   data stream" failure), pending-requests AC-1 — every CX-006 and CX-005 spec passed on both phones
                   re-run of those four alone: 7 passed, 2 failed: guest-details and pending-requests pass (load flakes); owner-sign-in AC-1 (known Windows-WebKit "rewinding of the data stream", passes on CI Linux) and double-booking AC-1 (recorded by the CX-010 and port sessions as the same Windows-WebKit class) fail on this machine only; this branch touches neither. CI Linux runs both phones
scaffold           Tests 9 passed (9)
generate           no diff (only the screenshots) · lint-plan passed · test-tools OK
```

## Verified
| §9 item | Verdict | Evidence |
|---|---|---|
| AC-1 proved by a named test | ✅ | `e2e/before-after.spec.ts` (Android 360 px + iPhone): "AC-1: dragging the handle moves the comparison with the finger, and it works by keyboard too" — mouse drag in steps, handle and clip edge within 2 px of the pointer after every step, no transition, value = position; real CDP touch drag on Android; Home/→/End; grip inside the card at the end. "AC-1: a finger scrolling the page over the photo leaves the handle alone; a tap moves it" (real CDP vertical swipe on Android; touch tap on both). "AC-1: the handle is reached with Tab and shows where focus is". 15 component tests `AC-1:` in `beforeAfter.test.tsx`, 5 in `gallery.test.tsx` |
| Matches the prototype screen | ✅ | `#gallery` chips + full-width comparison cards (C-059). Screenshots `screenshots/*-{1-middle,2-dragged,3-keyboard-end,4-laptop}.webp` |
| Loading, empty, error, success states | ✅ | loading = blurred previews in reserved space, fade-in once both sides load (component test); error = "Couldn't load" + Try again on the card (component test); empty = no chip and no section without pairs (component test); success = the slider (screenshots) |
| 360 px Android Chrome and iPhone Safari | ✅ | both Playwright projects pass `before-after.spec.ts`; screenshots for both |
| No console errors; no layout shift | ✅ | both pictures reserve their space with the pair's aspect ratio; previews fill it before load; no console errors from the gallery in the runs |
| Keyboard; accessible names; focus visible | ✅ | `role="slider"` named "Before and after: <alt>", `aria-valuetext` "N% before"; arrows/PgUp/PgDn/Home/End without page scroll; Tab reaches it, focus outline (e2e); axe clean (component test) |
| Reduced motion; contrast AA light/dark | ✅ | no animation while dragging; fade uses `--motion` (0 ms with reduced motion); labels and grip use token pairs proved AA by FND-003 V-2 |
| Firestore rules updated in the same PR | n/a | no Firestore data (D-002, C-054, C-060) |
| Rules tests for the five identities | n/a | as above; full rules suite still passes |
| Transactions | n/a | no state changes |
| Server timestamps | n/a | no writes |
| No personal data public | ✅ | placeholder abstract pairs and generic captions; tool strips metadata (file test checks no EXIF/XMP/ICCP); real pairs need the customer's consent (C-055) |
| Issue READY when work started | ✅ | `check-story-dependencies.py --story CX-006` → `🟢 S4 READY CX-006 before-after` |
| Branch name, cut from latest dev | ✅ | `story/CX-006-before-after` from `origin/dev`; latest `origin/dev` merged in and re-tested |
| Plan written and approved before coding | ✅ | Plan above, approved under D-007 |
| Every AC/V has a test seen failing | ✅ | Proved → red run (19 failed) and 14 mutations |
| `npm run check` + build pass locally, rules tests | ✅ | Full suite below |
| No changes outside scope | ✅ | decisions C-059, C-060; home link left to CX-008 (C-056) |
| Review complete, Status Done | ✅ | this file |
| PR template, Closes #53, CI green | see PR | |
| Reviewed with /review-pr | see PR | |

## Deviations
C-059 (market practice: pairs inside the gallery behind a *Before / after* chip; slider behaviour), C-060 (no rules test:
no Firestore data, as C-054).

## Stubbed
Pairs are 3 abstract placeholders (C-008) until the owner sends real before/after photos with the customer's consent
(`python tools/run.py gallery`). Home link to `/gallery`: CX-008 per C-056.
