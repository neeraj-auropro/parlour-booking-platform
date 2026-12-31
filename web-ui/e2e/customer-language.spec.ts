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

/** Every string the seed and the gallery data hold: owner-typed text, shown as typed in any language (C-083). */
function strings(value: unknown): string[] {
  if (typeof value === 'string') return [value]
  if (Array.isArray(value)) return value.flatMap(strings)
  if (value && typeof value === 'object') return Object.values(value).flatMap(strings)
  return []
}
const photos = JSON.parse(readFileSync('gallery/photos.json', 'utf8')) as unknown
const OWNER_TEXT = [...new Set([...strings(sample), ...strings(photos), 'Sneha', 'sensitive skin'])].filter(
  (s) => /[A-Za-z]{3,}/.test(s),
)

// Runs in the browser (the e2e TypeScript setup has no DOM types): English words of 3+ letters left in visible text
// or accessible names, after removing owner-typed text and the brand names the app keeps in Latin letters.
const ENGLISH_LEFT = (allowed: string[]) => `(() => {
  const allowed = ${JSON.stringify(allowed)}.sort((a, b) => b.length - a.length)
  const brands = /\\b(WhatsApp|Google|Maps|Safari|Chrome|iPhone|Android|Gmail|AM|PM)\\b/g
  const strip = (t) => { for (const a of allowed) t = t.split(a).join(' '); return t.replace(brands, ' ') }
  const found = []
  const check = (t, where) => { if (t && /[A-Za-z]{3,}/.test(strip(t))) found.push(where + ': ' + t.trim().slice(0, 60)) }
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const el = n.parentElement
    if (!el || el.closest('script,style,noscript')) continue
    const s = getComputedStyle(el)
    if (s.display === 'none' || s.visibility === 'hidden') continue
    check(n.textContent, 'text')
  }
  for (const el of document.body.querySelectorAll('*'))
    for (const a of ['aria-label', 'placeholder', 'title', 'alt']) check(el.getAttribute(a), a)
  return found
})()`

async function noEnglish(page: Page, name: string) {
  // wait for the page to settle: no loading skeleton left
  await expect(page.getByRole('status', { name: te('common.loading') })).toHaveCount(0, { timeout: 15_000 })
  await expect(page.locator('main')).toContainText(/[ఀ-౿]/)
  expect(await page.evaluate<string[]>(ENGLISH_LEFT(OWNER_TEXT)), name).toEqual([])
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
