// BKG-007 end to end on the emulators (seeded owner and menu), at phone sizes.
import { expect, test, type Page } from '@playwright/test'
import { timeLabel } from '../src/booking/availability'
import { shortDate } from '../src/booking/blocks'
import { parlourDate } from '../src/booking/slots'
import { ADMIN, DOCS } from './support'

const OWNER = { email: process.env.SEED_OWNER_EMAIL ?? '', password: process.env.SEED_OWNER_PASSWORD ?? '' }
// 3 or 4 days ahead, never a Tuesday (the seeded weekly day off).
const DAY =
  [3, 4]
    .map((n) => parlourDate(new Date(Date.now() + n * 86_400_000)))
    .find((d) => new Date(`${d}T00:00:00Z`).getUTCDay() !== 2) ?? ''
const made: string[] = []

async function ownerRequests(page: Page) {
  await page.goto('/owner/requests')
  await page.getByLabel('Email').fill(OWNER.email)
  await page.getByLabel('Password').fill(OWNER.password)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('heading', { name: 'Requests', level: 1 })).toBeVisible()
}

test.afterEach(async () => {
  for (const path of made.splice(0)) await fetch(`${DOCS}/${path}`, { method: 'DELETE', headers: ADMIN })
  await fetch(`${DOCS}/slots/${DAY}`, { method: 'DELETE', headers: ADMIN })
})

test("AC-1: Confirm makes the booking Confirmed and the customer's status page updates immediately", async ({
  page,
  browser,
}) => {
  test.slow()
  // The customer requests 5:00 PM and keeps her status page open.
  await page.goto('/menu')
  await page.getByRole('button', { name: /^Fruit facial/ }).click()
  await page.getByRole('link', { name: 'Pick a time' }).click()
  await page
    .getByRole('group', { name: 'Day' })
    .getByRole('button', { name: shortDate(DAY).split(' ').slice(0, 2).join(' ') })
    .click()
  await page
    .getByRole('group', { name: 'Free times' })
    .getByRole('button', { name: timeLabel('17:00'), exact: true })
    .click()
  await page.getByRole('link', { name: 'Continue' }).click()
  await page.getByLabel('Name').fill('Sneha')
  await page.getByLabel('Phone (WhatsApp)').fill('98765 43210')
  await page.getByRole('button', { name: 'Review booking' }).click()
  await page.getByRole('button', { name: 'Request booking' }).click()
  await expect(page.getByRole('heading', { name: 'Waiting for the parlour to confirm' })).toBeVisible()
  made.push(`bookings/${new URL(page.url()).pathname.split('/').pop() ?? ''}`)

  // The owner confirms it on her phone.
  const ownerContext = await browser.newContext({ ...test.info().project.use })
  try {
    const owner = await ownerContext.newPage()
    await ownerRequests(owner)
    await owner
      .getByRole('button', { name: `Confirm Sneha, ${shortDate(DAY)} ${timeLabel('17:00')}` })
      .click()
    await expect(owner.getByRole('status')).toContainText(
      `Confirmed: Sneha, ${shortDate(DAY)} · ${timeLabel('17:00')}`,
    )
    await expect(owner.getByRole('article').filter({ hasText: 'Sneha' })).toHaveCount(0)
    await owner.screenshot({
      path: `test-results/evidence/BKG-007-owner-${test.info().project.name}.png`,
      fullPage: true,
    })
  } finally {
    await ownerContext.close()
  }
  // Her page changes without a refresh.
  await expect(page.getByRole('heading', { name: "You're booked!" })).toBeVisible()
  await page.screenshot({
    path: `test-results/evidence/BKG-007-customer-${test.info().project.name}.png`,
    fullPage: true,
  })
})

test('V-1: an expired or cancelled request cannot be confirmed; the owner is told why', async ({
  page,
}, info) => {
  const id = `late-${info.project.name}`
  made.push(`bookings/${id}`, `customers/e2e-${id}`)
  await fetch(`${DOCS}/customers/e2e-${id}`, {
    method: 'PATCH',
    headers: ADMIN,
    body: JSON.stringify({ fields: { name: { stringValue: 'Asha' }, phone: { stringValue: '9876543210' } } }),
  })
  // A request that expires 8 seconds from now: still on her screen (re-checked every 30 s) when she taps.
  const seeded = Date.now()
  await fetch(`${DOCS}/bookings/${id}`, {
    method: 'PATCH',
    headers: ADMIN,
    body: JSON.stringify({
      fields: {
        customerId: { stringValue: `e2e-${id}` },
        status: { stringValue: 'requested' },
        date: { stringValue: DAY },
        start: { stringValue: '11:00' },
        minutes: { integerValue: '60' },
        items: { arrayValue: {} },
        totalPrice: { integerValue: '900' },
        note: { stringValue: '' },
        expiryHours: { integerValue: '4' },
        createdAt: { timestampValue: new Date(seeded - 4 * 3_600_000 + 8_000).toISOString() },
      },
    }),
  })
  await ownerRequests(page)
  const card = page.getByRole('article').filter({ hasText: 'Asha' })
  await expect(card).toBeVisible()
  await page.waitForTimeout(Math.max(0, seeded + 10_000 - Date.now()))
  await card.getByRole('button', { name: /^Confirm Asha/ }).click()
  await expect(card.getByRole('alert')).toContainText(
    /This request expired at .*, so it can't be confirmed\./,
  )
})
