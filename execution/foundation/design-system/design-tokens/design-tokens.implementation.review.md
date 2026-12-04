# Implementation review: FND-003 Design tokens
**Status**: Done
**Branch**: story/FND-003-design-tokens  Â·  **Issue**: #4  Â·  **PR**: â€”

## Plan

### Approach
The tokens come from the merged personas prototype (`mocks/personas-prototype.html`, `:root`), which
is the source of truth for screens. One file, `web-ui/src/styles/tokens.css`, holds every token
as a CSS custom property: colours (light in `:root`; dark under
`@media (prefers-color-scheme: dark)` for `:root:not([data-theme="light"])` and again under
`:root[data-theme="dark"]`, exactly as in the prototype), font families, type sizes, spacing,
radii, shadows, motion duration (0 ms under `prefers-reduced-motion`) and the 48 px tap size.

Tailwind CSS v4 (technology.md) is wired through `@tailwindcss/vite`. `src/styles/index.css`
imports Tailwind and `tokens.css`, then maps the tokens into Tailwind's theme with
`@theme inline { --color-*: initial; --color-ink: var(--ink); â€¦ }`. Resetting the colour namespace
removes Tailwind's default palette, so `bg-red-500` and similar cannot be used: **only token
colours exist** (AC-1). Because every colour utility resolves to a `var(--â€¦)` whose value changes
in dark mode, switching the phone to dark restyles every screen with no per-component code.

Fonts are self-hosted with `@fontsource-variable/fraunces` (headings) and
`@fontsource-variable/inter` (text) â€” no Google Fonts request, works offline, â‚¹0.

`App.tsx` (still the FND-005 placeholder) is restyled with token utilities only, as the first user.

### Files
| File | Change |
|---|---|
| `web-ui/package.json`, lockfile | `tailwindcss` 4.3.5, `@tailwindcss/vite` 4.3.5 (peer `vite ^8` âœ“), `@fontsource-variable/inter` 5.3.0, `@fontsource-variable/fraunces` 5.3.0, all exact |
| `web-ui/vite.config.ts` | add the `tailwindcss()` plugin |
| `web-ui/src/styles/tokens.css` | New. All tokens, light + dark + reduced motion |
| `web-ui/src/styles/index.css` | New. `@import "tailwindcss"`, fonts, `tokens.css`, `@theme inline` mapping, base `body` styles |
| `web-ui/src/main.tsx` | import `./styles/index.css` |
| `web-ui/src/App.tsx` | placeholder styled with token utilities |
| `web-ui/src/styles/tokens.test.ts` | New. AC-1, V-1, V-2 tests |
| `mocks/personas-prototype.html` | only if V-2 finds a failing contrast pair: the same value fixed in both places |

### Data & rules
None.

### Tests (`web-ui/src/styles/tokens.test.ts`, Vitest; each written first and seen failing)
| ID | Test title | Asserts |
|---|---|---|
| AC-1 | `AC-1: every colour token is defined for light and dark, and Tailwind exposes only token colours` | the colour tokens in the light block and the dark block(s) are the same set and every one has a value; the `@theme` block resets `--color-*` and maps each `--color-x` to `var(--x)`; every token named in the prototype's `:root` exists in `tokens.css` with the same light value |
| AC-1 | `AC-1: the built CSS has no default Tailwind palette and switches colours in dark mode` | runs `vite build`; the emitted CSS contains token utilities used by App (e.g. `bg-bg`, `text-ink`), contains a `prefers-color-scheme: dark` block, and contains **no** default palette variable such as `--color-red-500` |
| V-1 | `V-1: no raw colour values outside the token file` | scans `src/**/*.{ts,tsx,css}` except `tokens.css` and tests for `#rgb`/`#rrggbb(aa)`, `rgb(`, `rgba(`, `hsl(`, `oklch(`; none allowed |
| V-2 | `V-2: text and background token pairs meet WCAG AA in light and dark` | WCAG 2.x relative-luminance contrast â‰¥ 4.5 for text pairs (ink/bg, ink/surface, ink/surface-2, muted/bg, muted/surface, primary/bg, primary/surface, primary-ink/primary, primary/primary-soft, success/success-soft, warning/warning-soft, danger/danger-soft, info/info-soft) in both themes |

### States
None (no screen).

### Risks
| Risk | Caught by |
|---|---|
| A default Tailwind colour sneaks in | `--color-*: initial` + AC-1 build test |
| A token missing in dark mode (stays light) | AC-1 same-set test |
| A hex colour typed in a component | V-1 scan |
| Prototype colours fail contrast | V-2; fix the value in both the prototype and `tokens.css` |
| Tokens drift from the prototype | AC-1 compares light values with the prototype's `:root` |

### Out of scope
- Components (buttons, fields, chipsâ€¦) â†’ FND-004
- Routing / app shell â†’ FND-005
- Visual regression screenshots â†’ screen stories (Playwright)

### Approval
Approved under the standing approval of 2026-12-04 (D-007).

## Built

| Commit | What |
|---|---|
| `298172a` | Tailwind 4.3.5 + `@tailwindcss/vite`, self-hosted Fraunces/Inter; `src/styles/tokens.css`, `src/styles/index.css`; `vite.config.ts` plugin + unit-test include; `main.tsx` imports styles; `App.tsx` uses token utilities; `tests/unit/tokens.test.ts`; prototype colour fix |

Differences from the plan:
- The tests live in `web-ui/tests/unit/tokens.test.ts` (Node environment), not `src/styles/`:
  they read files and run a build, and `src/` is type-checked without Node types on purpose
  (FND-001 review S-2). `vite.config.ts` now includes `tests/unit/**/*.test.ts` in the unit run.
- V-2 found two prototype colours below AA in light mode: `--success` `#2f7d5b` on `--success-soft`
  (4.32) and `--warning` `#9a6512` on `--warning-soft` (4.38). Both darkened â€”
  `#276b4d` and `#87580f` â€” in `tokens.css` **and** `mocks/personas-prototype.html`, as the plan
  allowed.

## Proved

### Failing first (2026-12-04, before `tokens.css` / `index.css` existed)
```
Ã— AC-1: every colour token is defined for light and dark, and Tailwind exposes only token colours
    Error: ENOENT â€¦ src/styles/tokens.css
Ã— AC-1: the built CSS has no default Tailwind palette and switches colours in dark mode
    AssertionError: expected '' to match /\.bg-bg\b/
Ã— V-2: text and background token pairs meet WCAG AA in light and dark
    Error: ENOENT â€¦ src/styles/tokens.css
Tests  3 failed | 1 passed (4)
```
V-1 guards against something not yet present (no colours in `src/`), so it passed; proved by
mutation: `style={{ color: '#fff' }}` in `App.tsx` â†’
`AssertionError: expected [ 'src\App.tsx: #fff' ] to deeply equal []`.
Then V-2 failed on the prototype colours: `light success on success-soft: 4.32`,
`light warning on warning-soft: 4.38` â†’ fixed as above.

### Passing
`npm run check` exit 0: ESLint clean, `All matched files use Prettier code style!`, `tsc` clean,
`Tests 5 passed (5)` (4 token tests + App). `npm run build` exit 0
(`dist/assets/index-â€¦.css 12.87 kB`, `âœ“ built in 219ms`). Scaffold suite on the commit:
`Test Files 5 passed (5)  Tests 9 passed (9)`.

Mutations: removing `--color-*: initial;` fails AC-1; deleting one dark token fails AC-1.

In the browser (dev server, 375 px): light â€” rose heading on cream; dark â€” pink heading
`rgb(224, 138, 168)` on `rgb(23, 17, 20)`; font `"Fraunces Variable"`; no console errors.

`npm run test:rules`: not applicable (no `firebase.json`).

## Verified

| Â§9 item | Verdict | Evidence |
|---|---|---|
| **AC-1** proved by a named test | âœ… | Two `AC-1:` tests pass; mutations (palette reset removed, dark token missing) fail them; browser check above |
| **V-1** raw hex outside the token file fails | âœ… | `V-1:` test; `#fff` mutation fails it |
| **V-2** AA contrast in both themes, by a test | âœ… | `V-2:` test over 13 pairs Ã— 2 themes; it caught 2 real failures, fixed |
| Standard checks â€” ui (not applicable: kind is `infra`/design system; no screen) | âœ… | â€” |
| Works from a clean clone | âœ… | Scaffold AC-1 (fresh clone â†’ `npm ci`, `check`, `build`) passes on `298172a` |
| No secrets or personal data | âœ… | gitleaks on commit; no data |
| README/CONTRIBUTING for new commands | âœ… | No new command |
| Issue READY at start | âœ… | `check-deps --story FND-003` â†’ `ðŸŸ¢ S0 READY` |
| Branch name, cut from latest `dev` | âœ… | `story/FND-003-design-tokens` from `17fc040` |
| Plan before code | âœ… | Plan recorded before `298172a` (standing approval, D-007) |
| AC/V tests titled and failed first | âœ… | Above (V-1 by mutation) |
| `npm run check` + build pass, output pasted | âœ… | Above |
| No out-of-scope changes; deviations recorded | âœ… | Prototype colour fix allowed by plan; test location recorded |
| Review `Status: Done` | âœ… | This file |
| PR template, `Closes #4`, CI green | â³ | At merge |
| `/review-pr` | â³ | At review |

## Review fixes (PR #75)

Independent review: no blocking findings; five should-fix, all fixed:

| Finding | Fix |
|---|---|
| Dark mode kept the light shadow (`color-mix` of `--ink`, pale glow in dark) | `--shadow` now equals the prototype's in light and has the prototype's black dark value in both dark blocks; AC-1 now compares **every** prototype token (light and dark, not just hex) after normalising formatting |
| Tailwind's default spacing / type / radius / shadow / font scales were live (`p-6`, `text-3xl` were not tokens); token names clashed with Tailwind theme names | `@theme inline` resets `--spacing`, `--spacing-*`, `--text-*`, `--font-*`, `--radius-*`, `--shadow-*` and maps them to tokens under different names (`text-display`, `rounded-card`, `font-heading`, `min-h-tap`, …); type tokens renamed `--fs-*` so nothing points at itself; `App.tsx` uses `p-5`, `font-heading`, `text-display` |
| The build-based palette test proved nothing (Tailwind emits only used variables) | Replaced by compiling the real `index.css` with `@tailwindcss/node` `compile()` and asking for specific classes: `bg-red-500`, `text-white`, `p-7`, `m-8`, `text-3xl`, `rounded-xl`, `shadow-lg`, `font-sans` generate **nothing**; token classes do |
| V-1 missed named colours, arbitrary values, other file types | V-1 now scans `src/**/*.{ts,tsx,js,jsx,css,html,svg}` and `index.html` for hex, colour functions (incl. `color-mix`), Tailwind arbitrary values other than `[var(--token)]`, and named colours after colour properties |
| Missing contrast pairs; accent unchecked | V-2 adds muted/surface-2 and success/warning/danger/info on surface (18 pairs × 2 themes, all ≥ 4.5); new test: `--accent` is decoration only (`text-accent` banned) |
| Fraunces optical sizing | `@fontsource-variable/fraunces/opsz.css` (opsz + wght axes, as in the prototype) |

Evidence after the fixes: `npm run check` exit 0 (`Tests 6 passed (6)`), `npm run build` exit 0.
Mutations each fail the suite: `bg-[white]`, `style={{ color: 'white' }}`, `text-accent`, dark
`--shadow` removed. (The first run of the new compile test flagged `p-6` as forbidden-but-present:
my list was wrong — `p-6` is the `--space-6` token — and was changed to `p-7`.)

## Deviations
Test location (`tests/unit/`) and two prototype colours darkened for AA (recorded above). Type
tokens renamed `--fs-*` after review (the prototype has no type-size tokens, so no drift).
