// BKG-006 end to end on the emulators (seeded owner), at phone sizes.
import { expect, test, type Page } from '@playwright/test'
import { ADMIN, DOCS, testDay } from './support'

const OWNER = { email: process.env.SEED_OWNER_EMAIL ?? '', password: process.env.SEED_OWNER_PASSWORD ?? '' }
const DAY = testDay()
const ids: string[] = []

async function put(path: string, fields: object) {
  const res = await fetch(`${DOCS}/${path}`, {
    method: 'PATCH',
    headers: ADMIN,
    body: JSON.stringify({ fields }),
  })
  expect(res.ok).toBe(true)
}

/** A waiting request from `name`, made `minutesAgo` minutes ago (as the app would have written it). */
async function request(id: string, name: string, minutesAgo: number, start = '11:00') {
  ids.push(id)
  await put(`customers/e2e-${id}`, { name: { stringValue: name }, phone: { stringValue: '9876543210' } })
  await put(`bookings/${id}`, {
    customerId: { stringValue: `e2e-${id}` },
    status: { stringValue: 'requested' },
    date: { stringValue: DAY },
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
    createdAt: { timestampValue: new Date(Date.now() - minutesAgo * 60_000).toISOString() },
  })
}

async function signIn(page: Page) {
  await page.goto('/owner/requests')
  await page.getByLabel('Email').fill(OWNER.email)
  await page.getByLabel('Password').fill(OWNER.password)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('heading', { name: 'Requests', level: 1 })).toBeVisible()
}

test.afterEach(async () => {
  for (const id of ids.splice(0)) {
    await fetch(`${DOCS}/bookings/${id}`, { method: 'DELETE', headers: ADMIN })
    await fetch(`${DOCS}/customers/e2e-${id}`, { method: 'DELETE', headers: ADMIN })
  }
})

test("AC-1: each request shows the customer's name, services, date, time and how long until it expires, oldest first", async ({
  page,
}, info) => {
  const tag = info.project.name
  await request(`newer-${tag}`, 'Priya', 10, '12:00')
  await request(`older-${tag}`, 'Sneha', 90)
  await signIn(page)
  const cards = page.getByRole('article')
  await expect(cards).toHaveCount(2)
  await expect(cards.nth(0)).toContainText('Sneha')
  await expect(cards.nth(0)).toContainText('11:00 AM · 1 hr')
  await expect(cards.nth(0)).toContainText('Fruit facial · ₹900')
  await expect(cards.nth(0)).toContainText(/Auto-declines in 2 hr (29|30) min if not answered/)
  await expect(cards.nth(1)).toContainText('Priya')
  await page.screenshot({ path: `test-results/evidence/BKG-006-requests-${tag}.png`, fullPage: true })
})

test('AC-2: a new request appears in the list without a refresh', async ({ page }, info) => {
  const tag = info.project.name
  await request(`first-${tag}`, 'Sneha', 5)
  await signIn(page)
  await expect(page.getByRole('article')).toHaveCount(1)
  await request(`arrives-${tag}`, 'Meena', 0, '15:00')
  await expect(page.getByRole('article').filter({ hasText: 'Meena' })).toBeVisible()
})

test('V-1: requests that have expired or been cancelled leave the list within one minute', async ({
  page,
}, info) => {
  test.setTimeout(150_000)
  const tag = info.project.name
  const LEAD = 45 // seconds until Asha's request expires
  const expiresAt = Date.now() + LEAD * 1000
  // Expires 45 seconds from now: room for her sign-in (slow on WebKit under load; with 20 s it could expire before
  // the list was first counted). Another is cancelled while the list is open.
  await request(`expiring-${tag}`, 'Asha', 4 * 60 - LEAD / 60)
  await request(`cancelled-${tag}`, 'Kavya', 30)
  await request(`stays-${tag}`, 'Ritu', 30, '14:00')
  await signIn(page)
  await expect(page.getByRole('article')).toHaveCount(3)
  await fetch(`${DOCS}/bookings/cancelled-${tag}?updateMask.fieldPaths=status`, {
    method: 'PATCH',
    headers: ADMIN,
    body: JSON.stringify({ fields: { status: { stringValue: 'cancelled' } } }),
  })
  await expect(page.getByRole('article').filter({ hasText: 'Kavya' })).toHaveCount(0)
  // Gone within one minute of its expiry.
  await expect(page.getByRole('article').filter({ hasText: 'Asha' })).toHaveCount(0, {
    timeout: expiresAt + 60_000 - Date.now(),
  })
  await expect(page.getByRole('article').filter({ hasText: 'Ritu' })).toBeVisible()
})
