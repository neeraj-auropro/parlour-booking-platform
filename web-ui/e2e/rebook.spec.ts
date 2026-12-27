// CX-011 end to end on the emulators (seeded menu and hours), at phone sizes.
import { expect, test, type Page } from '@playwright/test'
import { timeLabel } from '../src/booking/availability'
import { shortDate } from '../src/booking/blocks'
import { ADMIN, DOCS, storedUser, testDay } from './support'

const DAY = testDay()
// Every test first signs a guest in through a whole booking flow (guest()). Late in a full Windows run each WebKit
// action takes ~7 s, so 3 × 30 s ran out mid-flow (traces, 2026-12-27); alone each test takes under 20 s.
test.describe.configure({ timeout: 180_000 })

const made: string[] = []
const restore: (() => Promise<unknown>)[] = []
const lastMonth = new Date(Date.now() - 30 * 86_400_000).toLocaleDateString('en-CA', {
  timeZone: 'Asia/Kolkata',
})

test.afterEach(async () => {
  for (const undo of restore.splice(0)) await undo()
  for (const path of made.splice(0)) await fetch(`${DOCS}/${path}`, { method: 'DELETE', headers: ADMIN })
  await fetch(`${DOCS}/slots/${DAY}`, { method: 'DELETE', headers: ADMIN })
})

const item = (id: string, name: string, minutes: number, price: number) => ({
  mapValue: {
    fields: {
      kind: { stringValue: 'service' },
      id: { stringValue: id },
      name: { stringValue: name },
      minutes: { integerValue: String(minutes) },
      price: { integerValue: String(price) },
    },
  },
})

/** Her visit last month, as the server holds it, at last month's prices (₹800 and ₹50). */
async function pastVisit(id: string, customerId: string, items: ReturnType<typeof item>[]) {
  made.push(`bookings/${id}`)
  const res = await fetch(`${DOCS}/bookings/${id}`, {
    method: 'PATCH',
    headers: ADMIN,
    body: JSON.stringify({
      fields: {
        customerId: { stringValue: customerId },
        status: { stringValue: 'done' },
        date: { stringValue: lastMonth },
        start: { stringValue: '12:00' },
        minutes: { integerValue: '75' },
        items: { arrayValue: { values: items } },
        totalPrice: { integerValue: '850' },
        note: { stringValue: '' },
        expiryHours: { integerValue: '4' },
        createdAt: { timestampValue: new Date(Date.now() - 31 * 86_400_000).toISOString() },
      },
    }),
  })
  expect(res.ok).toBe(true)
}

/** A guest session on this phone: she opens the menu and gives her details once (ACC-003). */
async function guest(page: Page): Promise<string> {
  await page.goto('/menu')
  await page.getByRole('button', { name: /^Upper lip/ }).click()
  await page.getByRole('link', { name: 'Pick a time' }).click()
  await page
    .getByRole('group', { name: 'Day' })
    .getByRole('button', { name: shortDate(DAY).split(' ').slice(0, 2).join(' ') })
    .click()
  await page
    .getByRole('group', { name: 'Free times' })
    .getByRole('button', { name: timeLabel('12:00'), exact: true })
    .click()
  await page.getByRole('link', { name: 'Continue' }).click()
  await page.getByLabel('Name').fill('Meena')
  await page.getByLabel('Phone (WhatsApp)').fill('98765 43210')
  await page.getByRole('button', { name: 'Review booking' }).click()
  await expect(page.getByRole('button', { name: 'Request booking' })).toBeVisible()
  const me = (await storedUser(page))?.uid ?? ''
  expect(me).not.toBe('')
  return me
}

async function bookAgain(page: Page) {
  await page.goto('/bookings')
  await page
    .getByRole('region', { name: 'Past' })
    .getByRole('link', { name: /^Book again/ })
    .click()
  await expect(page.getByRole('heading', { name: 'Pick a time' })).toBeVisible()
}

test("AC-1: Book again on a past booking preselects the same services at today's prices and opens Pick a time", async ({
  page,
}, info) => {
  const me = await guest(page)
  const id = `again-${info.project.name}`
  await pastVisit(id, me, [item('s5', 'Fruit facial', 60, 800), item('s1', 'Eyebrow threading', 15, 50)])
  await bookAgain(page)
  await expect(page).toHaveURL(/\/book\/slots$/)
  await expect(page.getByText(/no longer offered/)).toHaveCount(0)
  await page.screenshot({
    path: `test-results/evidence/CX-011-slots-${info.project.name}.png`,
    fullPage: true,
  })
  // Straight on: a time, her details, and the request is saved at today's prices.
  await page
    .getByRole('group', { name: 'Day' })
    .getByRole('button', { name: shortDate(DAY).split(' ').slice(0, 2).join(' ') })
    .click()
  await page
    .getByRole('group', { name: 'Free times' })
    .getByRole('button', { name: timeLabel('15:00'), exact: true })
    .click()
  await page.getByRole('link', { name: 'Continue' }).click()
  await page.getByLabel('Name').fill('Meena')
  await page.getByLabel('Phone (WhatsApp)').fill('98765 43210')
  await page.getByRole('button', { name: 'Review booking' }).click()
  await page.getByRole('button', { name: 'Request booking' }).click()
  await expect(page.getByRole('heading', { name: 'Waiting for the parlour to confirm' })).toBeVisible()
  const newId = new URL(page.url()).pathname.split('/').pop() ?? ''
  made.push(`bookings/${newId}`)
  const saved = (await (await fetch(`${DOCS}/bookings/${newId}`, { headers: ADMIN })).json()) as {
    fields: {
      totalPrice: { integerValue: string }
      items: {
        arrayValue: {
          values: {
            mapValue: { fields: { name: { stringValue: string }; price: { integerValue: string } } }
          }[]
        }
      }
    }
  }
  expect(
    saved.fields.items.arrayValue.values.map((v) => [
      v.mapValue.fields.name.stringValue,
      v.mapValue.fields.price.integerValue,
    ]),
  ).toEqual([
    ['Fruit facial', '900'],
    ['Eyebrow threading', '60'],
  ])
  expect(saved.fields.totalPrice.integerValue).toBe('960')
})

test('V-1: hidden or deleted services are left out with a note, not silently dropped', async ({
  page,
}, info) => {
  const me = await guest(page)
  // The owner hides Upper lip after her visit.
  const hide = (visible: boolean) =>
    fetch(`${DOCS}/services/s2?updateMask.fieldPaths=visible`, {
      method: 'PATCH',
      headers: ADMIN,
      body: JSON.stringify({ fields: { visible: { booleanValue: visible } } }),
    })
  restore.push(() => hide(true))
  expect((await hide(false)).ok).toBe(true)
  const id = `again-hidden-${info.project.name}`
  await pastVisit(id, me, [item('s5', 'Fruit facial', 60, 800), item('s2', 'Upper lip', 15, 50)])
  await bookAgain(page)
  await expect(page.getByText("Upper lip is no longer offered, so it isn't included.")).toBeVisible()
  await page.screenshot({
    path: `test-results/evidence/CX-011-left-out-${info.project.name}.png`,
    fullPage: true,
  })
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.screenshot({
    path: `test-results/evidence/CX-011-left-out-dark-${info.project.name}.png`,
    fullPage: true,
  })
})

test('Book again is reachable by keyboard and opens Pick a time, with no console errors', async ({
  page,
}, info) => {
  const me = await guest(page)
  await pastVisit(`again-keys-${info.project.name}`, me, [item('s5', 'Fruit facial', 60, 800)])
  // Collected from here on, after her guest request (the write that triggers WebKit's known Windows message).
  const problems: string[] = []
  page.on('console', (m) => {
    // Windows Playwright-WebKit only (see whatsapp-buttons.spec.ts); anything else counts.
    const webkitTransport = m.text().includes('rewinding of the data stream failed')
    if ((m.type() === 'error' || m.type() === 'warning') && !webkitTransport) problems.push(m.text())
  })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  // In the app, from the Bookings tab, as she does. (Opening any lazy route straight from its URL logs React
  // Router's app-wide "No `HydrateFallback`" warning: not this story's; reported as a follow-up.)
  await page.getByRole('link', { name: 'Bookings', exact: true }).click()
  const link = page
    .getByRole('region', { name: 'Past' })
    .getByRole('link', { name: /^Book again: Fruit facial/ })
  await expect(link).toBeVisible()
  await page.screenshot({
    path: `test-results/evidence/CX-011-my-bookings-${info.project.name}.png`,
    fullPage: true,
  })
  // Playwright's WebKit leaves links out of the Tab order (Safari's default): the keyboard is proved on Chromium.
  if (info.project.name !== 'iphone') {
    const ringed = page.locator('a:focus-visible', { hasText: 'Book again' })
    for (let n = 0; n < 40 && (await ringed.count()) === 0; n++) await page.keyboard.press('Tab')
    await expect(link).toBeFocused()
    await expect(link).not.toHaveCSS('outline-style', 'none')
    await page.keyboard.press('Enter')
  } else await link.click()
  await expect(page.getByRole('heading', { name: 'Pick a time' })).toBeVisible()
  expect(problems).toEqual([])
})
