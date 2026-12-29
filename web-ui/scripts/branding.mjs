// node scripts/branding.mjs — the parlour's name and colours in one place (go-live review P2). Reads branding.json
// and writes them into the build-time files that cannot read data: index.html (<title> and the iPhone home-screen
// title), public/manifest.webmanifest (installed app name, splash and status-bar colours) and scripts/icon.svg (the
// icon's colours). npm runs it before every `dev` and `build`. After the icon colours change, run
// `node scripts/make-icons.mjs` once to redraw the PNG icons. The colours must equal src/styles/tokens.css (C-002);
// tests/unit/branding.test.ts checks that, and that the three files match branding.json.
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const HEX = /^#[0-9a-f]{6}$/
const COLOURS = ['themeColor', 'backgroundColor']
const ICON_COLOURS = ['iconFrom', 'iconTo', 'iconCentre']

/** The branding, checked: a name, a short name of at most 12 characters (it sits under the icon), six-digit colours. */
const letters = (v) => [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(v)].length

export function checkBranding(b) {
  const text = (k, max) => {
    const v = b?.[k]
    // Visible characters, so a Telugu name counts as it reads (C-078); % would be read by Vite's %ENV% in index.html.
    if (typeof v !== 'string' || v.trim() !== v || v === '' || letters(v) > max || /[<>"&%]/.test(v))
      throw new Error(
        `branding.json: "${k}" must be 1–${String(max)} characters, without spaces at the ends or < > " & %`,
      )
  }
  text('name', 45)
  text('shortName', 12)
  for (const k of COLOURS)
    if (typeof b[k] !== 'string' || !HEX.test(b[k]))
      throw new Error(`branding.json: "${k}" must be a lower-case colour like #9c3d5e`)
  for (const k of ICON_COLOURS)
    if (b[k] !== undefined && (typeof b[k] !== 'string' || !HEX.test(b[k])))
      throw new Error(`branding.json: "${k}" must be a lower-case colour like #9c3d5e, or left out`)
  return b
}

export const readBranding = () =>
  checkBranding(JSON.parse(readFileSync(path.join(WEB, 'branding.json'), 'utf8')))

function replaceOnce(text, pattern, value, what) {
  if ((text.match(new RegExp(pattern.source, `${pattern.flags}g`)) ?? []).length !== 1)
    throw new Error(`branding: ${what} not found exactly once`)
  return text.replace(pattern, () => value)
}

/** index.html with the browser-tab title and the iPhone home-screen title. */
export function brandHtml(html, b) {
  const h = replaceOnce(html, /<title>[^<]*<\/title>/, `<title>${b.name}</title>`, '<title>')
  return replaceOnce(
    h,
    /<meta name="apple-mobile-web-app-title" content="[^"]*" \/>/,
    `<meta name="apple-mobile-web-app-title" content="${b.shortName}" />`,
    'apple-mobile-web-app-title',
  )
}

/** The manifest with the installed app's names and its splash and status-bar colours; every other line kept. */
export function brandManifest(json, b) {
  let m = json
  for (const [key, value] of [
    ['name', b.name],
    ['short_name', b.shortName],
    ['background_color', b.backgroundColor],
    ['theme_color', b.themeColor],
  ])
    m = replaceOnce(
      m,
      new RegExp(`^  "${key}": "[^"]*"`, 'm'),
      `  "${key}": ${JSON.stringify(value)}`,
      `manifest ${key}`,
    )
  JSON.parse(m) // still valid JSON
  return m
}

/** The icon with its gradient and centre colours. */
export function brandIcon(svg, b) {
  // A real logo has its own colours: drop iconFrom, iconTo and iconCentre from branding.json and the icon is kept.
  const parts = [
    [
      'iconFrom',
      /<stop offset="0" stop-color="#[0-9a-f]{6}"\/>/,
      (c) => `<stop offset="0" stop-color="${c}"/>`,
    ],
    [
      'iconTo',
      /<stop offset="1" stop-color="#[0-9a-f]{6}"\/>/,
      (c) => `<stop offset="1" stop-color="${c}"/>`,
    ],
    ['iconCentre', /<circle r="13" fill="#[0-9a-f]{6}"\/>/, (c) => `<circle r="13" fill="${c}"/>`],
  ]
  return parts.reduce(
    (s, [key, pattern, line]) =>
      b[key] === undefined
        ? s
        : replaceOnce(
            s,
            pattern,
            line(b[key]),
            `scripts/icon.svg ${key} (a new logo: remove ${key} from branding.json)`,
          ),
    svg,
  )
}

export const FILES = [
  ['index.html', brandHtml],
  ['public/manifest.webmanifest', brandManifest],
  ['scripts/icon.svg', brandIcon],
]

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const b = readBranding()
  for (const [rel, brand] of FILES) {
    const file = path.join(WEB, rel)
    const before = readFileSync(file, 'utf8')
    const after = brand(before, b)
    if (after !== before) {
      writeFileSync(file, after)
      console.log(`branding: updated ${rel}`)
      // The installed icons are PNGs drawn from icon.svg, not part of the build (review).
      if (rel === 'scripts/icon.svg')
        console.warn(
          'branding: the icon colours changed; run `node scripts/make-icons.mjs` to redraw public/icons/',
        )
    }
  }
}
