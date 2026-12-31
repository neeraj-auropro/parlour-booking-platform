// ADM-006: owner screens on tablet (768 px) and laptop (1280 px). Runs only on the `tablet` and `laptop` projects
// (e2e/owner-specs.ts WIDE_ONLY); the phone projects keep proving AC-4 with every other owner spec.
import { createRequire } from 'node:module'
import { expect, test, type Page } from '@playwright/test'
import { parlourDate } from '../src/booking/slots'
import { ADMIN, DOCS, testDay } from './support'

const AXE = createRequire(import.meta.url).resolve('axe-core/axe.min.js')
const OWNER = { email: process.env.SEED_OWNER_EMAIL ?? '', password: process.env.SEED_OWNER_PASSWORD ?? '' }
const TABS = [
  { name: 'Today', path: '/owner' },
  { name: 'Requests', path: '/owner/requests' },
  { name: 'Calendar', path: '/owner/calendar' },
  { name: 'Settings', path: '/owner/settings' },
]

async function signIn(page: Page) {
  await page.goto('/owner')
  await page.getByLabel('Email').fill(OWNER.email)
  await page.getByLabel('Password').fill(OWNER.password)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('heading', { name: /^Today · /, level: 1 })).toBeVisible()
}

const box = async (page: Page, selector: Parameters<Page['locator']>[0]) => {
  const b = await page.locator(selector).first().boundingBox()
  if (!b) throw new Error('no box for ' + JSON.stringify(selector))
  return b
}

const noSidewaysScroll = (page: Page) =>
  page.evaluate<boolean>('document.documentElement.scrollWidth <= document.documentElement.clientWidth')

test('AC-1: the owner nav is a side column on the left, marks the current page, and the bottom bar is gone', async ({
  page,
}) => {
  await signIn(page)
  const vp = page.viewportSize() ?? { width: 0, height: 0 }
  const nav = page.getByRole('navigation', { name: 'Owner' })
  await expect(nav).toHaveCount(1)
  for (const tab of TABS) {
    await nav.getByRole('link', { name: tab.name, exact: true }).click()
    await expect(page).toHaveURL(new RegExp(`${tab.path}$`))
    await expect(nav.getByRole('link', { name: tab.name, exact: true })).toHaveAttribute(
      'aria-current',
      'page',
    )
    const n = await nav.boundingBox()
    const m = await box(page, 'main')
    expect(n).not.toBeNull()
    if (!n) return
    expect(n.x).toBeLessThanOrEqual(1) // on the left
    expect(n.height).toBeGreaterThanOrEqual(vp.height - 2) // full height: not a bottom bar
    expect(n.width).toBeLessThan(vp.width / 3)
    expect(m.x).toBeGreaterThanOrEqual(n.x + n.width - 1) // the content sits beside it
  }
})

test('AC-2: the content fills the width up to a readable maximum, with no sideways scroll', async ({
  page,
}) => {
  await signIn(page)
  const vp = page.viewportSize() ?? { width: 0, height: 0 }
  for (const path of [
    ...TABS.map((t) => t.path),
    '/owner/customers',
    '/owner/settings/services',
    '/owner/earnings',
  ]) {
    await page.goto(path)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    // a real screen, never the not-found page (review: a wrong path passed silently)
    await expect(page.getByRole('heading', { name: "This page isn't here" })).toHaveCount(0)
    const m = await box(page, 'main')
    expect(m.y, `${path}: content starts under the bell, no gap`).toBeLessThan(120)
    expect(m.width, path).toBeGreaterThan(400)
    expect(m.width, path).toBeLessThanOrEqual(1200)
    expect(m.x + m.width, path).toBeLessThanOrEqual(vp.width + 1)
    expect(await noSidewaysScroll(page), path).toBe(true)
  }
})

test('V-4: the side nav works by keyboard, shows focus, has 44 px targets and passes axe in light and dark', async ({
  page,
}) => {
  await signIn(page)
  const nav = page.getByRole('navigation', { name: 'Owner' })
  for (const link of await nav.getByRole('link').all()) {
    const b = await link.boundingBox()
    expect(b?.height ?? 0).toBeGreaterThanOrEqual(44)
    expect(b?.width ?? 0).toBeGreaterThanOrEqual(44)
  }
  // Tab until the Requests link has focus (DOM order: content first, then the nav, C-092)
  const requests = nav.getByRole('link', { name: 'Requests', exact: true })
  const focused = `(() => { const a = document.activeElement; return !!a && a.closest('nav[aria-label="Owner"]') !== null && a.getAttribute('href') === '/owner/requests' })()`
  for (let i = 0; i < 60 && !(await page.evaluate<boolean>(focused)); i++) await page.keyboard.press('Tab')
  await expect(requests).toBeFocused()
  expect(await page.evaluate<string>('getComputedStyle(document.activeElement).outlineStyle')).not.toBe(
    'none',
  )
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/\/owner\/requests$/)
  await expect(requests).toHaveAttribute('aria-current', 'page')
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme })
    await page.addScriptTag({ path: AXE })
    const ids = await page.evaluate(async () => {
      const axe = (
        globalThis as unknown as { axe: { run: (c: unknown) => Promise<{ violations: { id: string }[] }> } }
      ).axe
      return (await axe.run({ include: [['nav[aria-label="Owner"]']] })).violations.map((v) => v.id)
    })
    expect(ids, scheme).toEqual([])
  }
})

const made: string[] = []
async function seed(path: string, fields: Record<string, unknown>) {
  made.push(path)
  await fetch(`${DOCS}/${path}`, { method: 'PATCH', headers: ADMIN, body: JSON.stringify({ fields }) })
}
test.afterEach(async () => {
  for (const path of made.splice(0)) await fetch(`${DOCS}/${path}`, { method: 'DELETE', headers: ADMIN })
})

const booking = (customerId: string, status: string, date: string, start: string) => ({
  customerId: { stringValue: customerId },
  status: { stringValue: status },
  date: { stringValue: date },
  start: { stringValue: start },
  minutes: { integerValue: '60' },
  items: {
    arrayValue: {
      values: [
        {
          mapValue: {
            fields: {
              kind: { stringValue: 'service' },
              id: { stringValue: 's5' },
              name: { stringValue: 'Fruit facial' },
              minutes: { integerValue: '60' },
              price: { integerValue: '900' },
            },
          },
        },
      ],
    },
  },
  totalPrice: { integerValue: '900' },
  note: { stringValue: '' },
  expiryHours: { integerValue: '4' },
  createdAt: { timestampValue: new Date().toISOString() },
})

/** Two requests waiting and two of today's appointments (one already started, so Mark done and No-show show). */
async function seedDay(tag: string) {
  const today = parlourDate(new Date())
  const people = [
    ['a', 'Wide Sneha'],
    ['b', 'Wide Lakshmi'],
    ['c', 'Wide Priya'],
    ['d', 'Wide Ritu'],
  ] as const
  for (const [id, name] of people)
    await seed(`customers/e2e-wide-${id}-${tag}`, {
      name: { stringValue: name },
      phone: { stringValue: '9876543210' },
    })
  await seed(`bookings/wide-a-${tag}`, booking(`e2e-wide-a-${tag}`, 'requested', testDay(), '11:00'))
  await seed(`bookings/wide-b-${tag}`, booking(`e2e-wide-b-${tag}`, 'requested', testDay(), '15:00'))
  await seed(`bookings/wide-c-${tag}`, booking(`e2e-wide-c-${tag}`, 'confirmed', today, '00:00'))
  await seed(`bookings/wide-d-${tag}`, booking(`e2e-wide-d-${tag}`, 'confirmed', today, '23:00'))
  return { started: `wide-c-${tag}` }
}

async function targetsOk(page: Page, name: RegExp) {
  const vp = page.viewportSize() ?? { width: 0, height: 0 }
  const all = page.getByRole('button', { name })
  await expect(all.first()).toBeVisible()
  const buttons = await all.all()
  expect(buttons.length, String(name)).toBeGreaterThan(0)
  for (const b of buttons) {
    const r = await b.boundingBox()
    expect(r, String(name)).not.toBeNull()
    if (!r) return
    expect(r.height, String(name)).toBeGreaterThanOrEqual(44)
    expect(r.width, String(name)).toBeGreaterThanOrEqual(44)
    expect(r.x + r.width, String(name)).toBeLessThanOrEqual(vp.width + 1)
  }
}

/** The list holding `item` lays its items out in two columns (whatever else the emulator holds from other specs). */
async function inTwoColumns(item: ReturnType<Page['locator']>) {
  // a real function (a string is evaluated as an expression, so an arrow inside it is never called)
  const tracks = await item.locator('xpath=ancestor::ul[1]').evaluate((ul: unknown) => {
    const g = globalThis as unknown as { getComputedStyle: (e: unknown) => { gridTemplateColumns: string } }
    return g.getComputedStyle(ul).gridTemplateColumns
  })
  expect(tracks.trim().split(/\s+/), tracks).toHaveLength(2)
  for (const t of tracks.trim().split(/\s+/)) expect(parseFloat(t), tracks).toBeGreaterThanOrEqual(220)
}

test('AC-3: lists sit side by side and every action button keeps a 44 px target', async ({ page }, info) => {
  test.slow() // seeds documents over REST, then signs in
  const { started } = await seedDay(info.project.name)
  await signIn(page)

  // requests: the cards flow into two columns
  await page.goto('/owner/requests')
  const cards = page.getByRole('article').filter({ hasText: /Wide Sneha|Wide Lakshmi/ })
  await expect(cards).toHaveCount(2)
  await inTwoColumns(cards.first())
  for (const n of [/^Confirm /, /^Decline /, /^Suggest another time /]) await targetsOk(page, n)
  const dir = process.env.SHOT_DIR
  if (dir)
    await page.screenshot({ path: `${dir}/owner-requests-cards-${info.project.name}.png`, fullPage: true })

  // today: the day's appointments flow into two columns
  await page.goto('/owner')
  const rows = page
    .getByRole('list', { name: "Today's appointments" })
    .getByRole('listitem')
    .filter({ hasText: /Wide Priya|Wide Ritu/ })
  await expect(rows).toHaveCount(2)
  await inTwoColumns(rows.first())

  // a started appointment: Mark done and No-show
  await page.goto(`/owner/booking/${started}`)
  for (const n of [/^Mark done/, /^No-show/]) await targetsOk(page, n)
  expect(await noSidewaysScroll(page)).toBe(true)
})

test('V-5: dialogs stay narrow and centred on a wide screen', async ({ page }, info) => {
  test.slow()
  await seedDay(info.project.name)
  await signIn(page)
  const vp = page.viewportSize() ?? { width: 0, height: 0 }
  await page.goto('/owner/requests')
  await page.getByRole('button', { name: /^Decline Wide Sneha/ }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  const d = await dialog.boundingBox()
  expect(d).not.toBeNull()
  if (!d) return
  expect(d.width).toBeLessThanOrEqual(400)
  expect(Math.abs(d.x - (vp.width - (d.x + d.width)))).toBeLessThanOrEqual(2)
})

test('scroll padding: a wide owner screen keeps no room for a bottom bar it does not have', async ({
  page,
}) => {
  await signIn(page)
  // the phone keeps tab bar + selection bar room (168 px); wide owner screens only the selection bar room
  // (--space-5 + --tap + --space-6 = 104 px)
  const pad = await page.evaluate<string>('getComputedStyle(document.documentElement).scrollPaddingBottom')
  expect(parseFloat(pad)).toBeLessThanOrEqual(105)
})
