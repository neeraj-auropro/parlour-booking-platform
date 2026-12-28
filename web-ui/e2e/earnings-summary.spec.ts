// ADM-005 end to end on the emulators (seeded owner), at phone sizes, then tablet and laptop widths (C-013).
// Other specs seed bookings in the same emulator at the same time, so the parlour's totals are not fixed here:
// each test seeds its own uniquely named items, priced high enough to lead "Top services", and checks those rows.
import { expect, test, type Page } from '@playwright/test'
import { ADMIN, DOCS } from './support'

const OWNER = { email: process.env.SEED_OWNER_EMAIL ?? '', password: process.env.SEED_OWNER_PASSWORD ?? '' }
const SHOTS = '../execution/admin-dashboard/earnings/earnings-summary/screenshots'
const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
const made: string[] = []

async function put(path: string, fields: object) {
  made.push(path)
  const res = await fetch(`${DOCS}/${path}`, {
    method: 'PATCH',
    headers: ADMIN,
    body: JSON.stringify({ fields }),
  })
  expect(res.ok).toBe(true)
}

/** A booking today with one stored item (name and price as sold). */
async function booking(id: string, status: string, name: string, price: number) {
  await put(`customers/c-${id}`, { name: { stringValue: 'Sneha' }, phone: { stringValue: '9876543210' } })
  const item = {
    mapValue: {
      fields: {
        kind: { stringValue: 'service' },
        id: { stringValue: `s-${id}` },
        name: { stringValue: name },
        price: { integerValue: String(price) },
        minutes: { integerValue: '60' },
      },
    },
  }
  await put(`bookings/${id}`, {
    customerId: { stringValue: `c-${id}` },
    status: { stringValue: status },
    date: { stringValue: today },
    start: { stringValue: '00:00' },
    minutes: { integerValue: '60' },
    items: { arrayValue: { values: [item] } },
    totalPrice: { integerValue: String(price) },
    note: { stringValue: '' },
    expiryHours: { integerValue: '4' },
    createdAt: { timestampValue: new Date(Date.now() - 86_400_000).toISOString() },
  })
}

async function open(page: Page) {
  await page.goto('/owner/earnings')
  await page.getByLabel('Email').fill(OWNER.email)
  await page.getByLabel('Password').fill(OWNER.password)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('heading', { name: 'Earnings', level: 1 })).toBeVisible()
}

const top = (page: Page) => page.getByRole('list', { name: 'Top services by revenue' })
const row = (page: Page, name: string) => top(page).getByRole('listitem').filter({ hasText: name })

test.afterEach(async () => {
  for (const path of made.splice(0)) await fetch(`${DOCS}/${path}`, { method: 'DELETE', headers: ADMIN })
})

test("AC-1: from Done bookings the owner sees today's, this week's and this month's totals, plus top services by revenue", async ({
  page,
}, info) => {
  const name = `Bridal glow ${info.project.name}`
  await booking(`earn-${info.project.name}`, 'done', name, 90_000)
  const problems: string[] = []
  // WebKit on Windows (local runs only, not CI's Linux) sometimes logs this transport message for a request it
  // then retries; it comes from the browser, not from the app, and is the one message not counted here.
  const windowsWebKitRetry = 'Send failed since rewinding of the data stream failed'
  page.on('console', (m) => {
    if ((m.type() === 'error' || m.type() === 'warning') && !m.text().includes(windowsWebKitRetry))
      problems.push(m.text())
  })
  await open(page)
  for (const period of ['Today', 'This week', 'This month']) {
    const button = page.getByRole('button', { name: new RegExp(`^${period} ₹`) })
    await expect(button).toBeVisible()
    await button.click()
    await expect(button).toHaveAttribute('aria-pressed', 'true')
    await expect(row(page, name)).toContainText('₹90,000 ·')
  }
  // Nothing on this screen logs an error or a warning (sign-in and the screen itself).
  expect(problems).toEqual([])
  await page.screenshot({ path: `${SHOTS}/ADM-005-earnings-${info.project.name}.png`, fullPage: true })
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.screenshot({ path: `${SHOTS}/ADM-005-earnings-dark-${info.project.name}.png`, fullPage: true })
})

test('V-1: cancelled, expired and no-show bookings never count; only Done ones do', async ({
  page,
}, info) => {
  const p = info.project.name
  await booking(`earn-ok-${p}`, 'done', `Kept ${p}`, 92_000)
  for (const status of ['cancelled', 'expired', 'no-show', 'declined', 'confirmed'])
    await booking(`earn-${status}-${p}`, status, `Not counted ${status} ${p}`, 99_000)
  await open(page)
  await page.getByRole('button', { name: /^Today ₹/ }).click()
  await expect(row(page, `Kept ${p}`)).toContainText('₹92,000 ·')
  await expect(top(page)).not.toContainText('Not counted')
})

test("V-2: totals use the price stored on each booking, not today's menu price", async ({ page }, info) => {
  const p = info.project.name
  const name = `Threading special ${p}`
  // Sold at ₹93,000; the menu now asks ₹1,000 for a service of the same name. The booking's price counts.
  await booking(`earn-price-${p}`, 'done', name, 93_000)
  await put(`services/menu-${p}`, {
    name: { stringValue: name },
    price: { integerValue: '1000' },
    minutes: { integerValue: '60' },
    hidden: { booleanValue: false },
  })
  await open(page)
  await page.getByRole('button', { name: /^Today ₹/ }).click()
  await expect(row(page, name)).toContainText('₹93,000 ·')
})

test('the screen works on a tablet and a laptop too: nothing scrolls sideways, every total shows', async ({
  page,
}, info) => {
  await booking(`earn-wide-${info.project.name}`, 'done', `Wide ${info.project.name}`, 94_000)
  await open(page)
  for (const size of [
    { width: 768, height: 1024 },
    { width: 1280, height: 800 },
  ]) {
    await page.setViewportSize(size)
    for (const period of ['Today', 'This week', 'This month'])
      await expect(page.getByRole('button', { name: new RegExp(`^${period} ₹`) })).toBeVisible()
    expect(await page.evaluate<boolean>('document.documentElement.scrollWidth <= window.innerWidth')).toBe(
      true,
    )
  }
  await page.screenshot({ path: `${SHOTS}/ADM-005-laptop-${info.project.name}.png` })
})
