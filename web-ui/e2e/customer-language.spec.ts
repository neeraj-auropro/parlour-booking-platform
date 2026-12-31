// LNG-002 end to end on the emulators, in Telugu: every customer route has no English left (AC-1, V-1), owner-typed
// text stays as typed (AC-2), and a booking goes from the menu to the status page with Telugu validation (AC-3).
// LNG_SHOTS=<dir> saves a full-page screenshot of every screen for the family's review of the AI drafts (V-3).
import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import * as sample from '../scripts/sample-data.mjs'
import { translate } from '../src/i18n/catalogue'
import { formatter } from '../src/i18n/format'
import { ADMIN, DOCS, testDay } from './support'

const te = (key: Parameters<typeof translate>[1], params?: Parameters<typeof translate>[2]) =>
  translate('te', key, params)
const SHOTS = process.env.LNG_SHOTS ?? ''
const DAY = testDay()

/** The display values of one seed document (names, titles, descriptions…): owner-typed text, shown as typed. */
const shown = (docs: Record<string, unknown>[], ...fields: string[]) =>
  docs.flatMap((d) => fields.map((f) => d[f])).filter((v): v is string => typeof v === 'string')
const gallery = JSON.parse(readFileSync('gallery/photos.json', 'utf8')) as {
  photos: Record<string, unknown>[]
  pairs?: Record<string, unknown>[]
}
const photos = [...gallery.photos, ...(gallery.pairs ?? [])]

/**
 * What the owner has typed right now, read from the emulator: other specs running alongside add their own services,
 * packages and offers (e.g. "Glow duo android"), which are owner-typed too and shown as typed (C-083).
 */
async function ownerTextNow(): Promise<string[]> {
  const out: string[] = []
  for (const [collection, fields] of [
    ['services', ['name', 'description']],
    ['packages', ['name']],
    ['categories', ['name']],
    ['offers', ['title']],
  ] as const) {
    const res = await fetch(`${DOCS}/${collection}?pageSize=300`, { headers: ADMIN })
    const body = (await res.json()) as { documents?: { fields?: Record<string, { stringValue?: string }> }[] }
    for (const d of body.documents ?? [])
      for (const f of fields) {
        const v = d.fields?.[f]?.stringValue
        if (v) out.push(v)
      }
  }
  return out
}
/** Owner-typed text, shown as typed in any language (C-083), and what the customer types in the AC-3 flow. */
const OWNER_TEXT = [
  ...new Set([
    ...shown([sample.settings], 'name', 'tagline', 'area'),
    ...shown(sample.categories, 'name'),
    ...shown(sample.services, 'name', 'description'),
    ...shown(sample.packages, 'name'),
    ...shown(sample.offers, 'title'),
    ...shown(photos, 'alt', 'category'),
    'Sneha',
    'sensitive skin',
  ]),
]

// Runs in the browser (the e2e TypeScript setup has no DOM types), with the same rules as englishLeft in
// src/test/telugu.tsx: English words of 2+ letters left in visible text, accessible names (aria-label,
// aria-valuetext, aria-description, placeholder, title, alt) or button values, after removing owner-typed text
// (each only as a whole occurrence, never inside an app word) and the Latin words the app keeps on purpose.
const ENGLISH_LEFT = (allowed: string[]) => `(() => {
  // Apple's own menu names in the iPhone install steps stay as an English iPhone shows them (plan decision)
  const keep = ['Add to Home Screen', 'Share', 'WhatsApp', 'Google', 'Maps', 'Safari', 'Chrome', 'iPhone', 'Android', 'Gmail', 'PM', 'AM', 'English']
  const escape = (s) => s.replace(/[.*+?^\${}()|[\\]\\\\]/g, '\\\\$&')
  const whole = (w) => new RegExp('(?<![A-Za-z0-9])' + escape(w) + '(?![A-Za-z0-9])', 'g')
  const patterns = [...${JSON.stringify(allowed)}.sort((a, b) => b.length - a.length), ...keep].map(whole)
  const strip = (t) => patterns.reduce((s, re) => s.replace(re, ' '), t)
  const found = []
  const check = (t, where) => { if (t && /[A-Za-z]{2,}/.test(strip(t))) found.push(where + ': ' + t.trim().slice(0, 60)) }
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const el = n.parentElement
    if (!el || el.closest('script,style,noscript')) continue
    const s = getComputedStyle(el)
    if (s.display === 'none' || s.visibility === 'hidden') continue
    check(n.textContent, 'text')
  }
  for (const el of document.body.querySelectorAll('*'))
    for (const a of ['aria-label', 'aria-valuetext', 'aria-description', 'placeholder', 'title', 'alt'])
      check(el.getAttribute(a), a)
  for (const el of document.body.querySelectorAll('button[value],input[type=button],input[type=submit]'))
    check(el.getAttribute('value') ?? el.value, 'value')
  return found
})()`

async function noEnglish(page: Page, name: string) {
  // wait for the page to settle: no loading skeleton left
  await expect(page.getByRole('status', { name: te('common.loading') })).toHaveCount(0, { timeout: 15_000 })
  await expect(page.locator('main')).toContainText(/[ఀ-౿]/)
  const allowed = [...new Set([...OWNER_TEXT, ...(await ownerTextNow())])]
  expect(await page.evaluate<string[]>(ENGLISH_LEFT(allowed)), name).toEqual([])
  if (SHOTS)
    await page.screenshot({ path: `${SHOTS}/${test.info().project.name}-te-${name}.png`, fullPage: true })
}

async function bookingsOn(date: string): Promise<{ name: string }[]> {
  const res = await fetch(`${DOCS}:runQuery`, {
    method: 'POST',
    headers: ADMIN,
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: 'bookings' }],
        where: { fieldFilter: { field: { fieldPath: 'date' }, op: 'EQUAL', value: { stringValue: date } } },
      },
    }),
  })
  const rows = (await res.json()) as { document?: { name: string } }[]
  return rows.flatMap((r) => (r.document ? [r.document] : []))
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript("localStorage.setItem('parlour-lang', 'te')")
})

test.afterEach(async () => {
  for (const d of await bookingsOn(DAY))
    await fetch(`${DOCS}/${d.name.split('/documents/')[1]}`, { method: 'DELETE', headers: ADMIN })
  await fetch(`${DOCS}/slots/${DAY}`, { method: 'DELETE', headers: ADMIN })
})

for (const [name, path] of [
  ['home', '/'],
  ['menu', '/menu'],
  ['gallery', '/gallery'],
  ['bookings', '/bookings'],
  ['me', '/me'],
  ['notifications', '/notifications'],
  ['slots-no-service', '/book/slots'],
  ['not-found', '/no-such-page'],
] as const) {
  test(`AC-1: ${path} in Telugu has no English left, and owner-typed text stays as typed (AC-2)`, async ({
    page,
  }) => {
    await page.goto(path)
    await noEnglish(page, name)
  })
}

test('AC-3: in Telugu she requests a booking from the home page to the status page, with Telugu validation', async ({
  page,
}) => {
  test.slow()
  await page.goto('/')
  await page
    .getByRole('link', { name: te('home.bookNow') })
    .first()
    .click()
  await expect(page.getByRole('button', { name: /^Fruit facial/ })).toBeVisible() // owner-typed, as typed (AC-2)
  await noEnglish(page, 'menu-list')
  await page.getByRole('button', { name: /^Fruit facial/ }).click()
  await page.getByRole('link', { name: te('menu.pickTime') }).click()
  await page
    .getByRole('group', { name: te('slots.dayLabel') })
    .getByRole('button', { name: formatter('te').date(DAY), exact: true })
    .click()
  const free = page.getByRole('group', { name: te('slots.timesLabel') })
  await free.getByRole('button', { disabled: false }).first().click()
  await noEnglish(page, 'slots')
  await page.getByRole('link', { name: te('common.continue') }).click()
  // validation in Telugu: a short phone number is refused and she stays on the form
  await page.getByLabel(te('details.name.field')).fill('Sneha')
  await page.getByLabel(te('details.phone.field')).fill('98765')
  await page.getByRole('button', { name: te('details.submit') }).click()
  await expect(page.getByText(te('details.phone.invalid'))).toBeVisible()
  await noEnglish(page, 'details-invalid')
  await page.getByLabel(te('details.phone.field')).fill('98765 43210')
  await page.getByLabel(te('details.note.field')).fill('sensitive skin')
  await page.getByRole('button', { name: te('details.submit') }).click()
  await expect(page.getByRole('heading', { name: te('confirm.title') })).toBeVisible()
  await noEnglish(page, 'confirm')
  await page.getByRole('button', { name: te('confirm.submit') }).click()
  await expect(page.getByRole('heading', { name: te('status.title.requested') })).toBeVisible()
  await noEnglish(page, 'status-requested')
  expect(await bookingsOn(DAY)).toHaveLength(1)
})
