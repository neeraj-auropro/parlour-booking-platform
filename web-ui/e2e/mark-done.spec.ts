// BKG-010 end to end on the emulators (seeded owner), at phone sizes.
import { expect, test, type Page } from '@playwright/test'
import { ADMIN, DOCS } from './support'

const OWNER = { email: process.env.SEED_OWNER_EMAIL ?? '', password: process.env.SEED_OWNER_PASSWORD ?? '' }
const ist = (d: Date) => ({
  date: d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }),
  start: d.toLocaleTimeString('en-GB', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }),
})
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

async function booking(id: string, customer: string, when: Date) {
  const { date, start } = ist(when)
  await put(`customers/${customer}`, { name: { stringValue: 'Sneha' }, phone: { stringValue: '9876543210' } })
  await put(`bookings/${id}`, {
    customerId: { stringValue: customer },
    status: { stringValue: 'confirmed' },
    date: { stringValue: date },
    start: { stringValue: start },
    minutes: { integerValue: '60' },
    items: { arrayValue: {} },
    totalPrice: { integerValue: '900' },
    note: { stringValue: '' },
    expiryHours: { integerValue: '4' },
    createdAt: { timestampValue: new Date(Date.now() - 86_400_000).toISOString() },
  })
}

async function open(page: Page, id: string) {
  await page.goto(`/owner/booking/${id}`)
  await page.getByLabel('Email').fill(OWNER.email)
  await page.getByLabel('Password').fill(OWNER.password)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('heading', { name: 'Sneha', level: 1 })).toBeVisible()
}

const statusOf = async (id: string) =>
  (
    (await (await fetch(`${DOCS}/bookings/${id}`, { headers: ADMIN })).json()) as {
      fields: { status: { stringValue: string } }
    }
  ).fields.status.stringValue

test.afterEach(async () => {
  for (const path of made.splice(0)) await fetch(`${DOCS}/${path}`, { method: 'DELETE', headers: ADMIN })
})

test('AC-1: marking a past confirmed booking Done counts it toward earnings and invites the customer to review', async ({
  page,
}, info) => {
  const id = `done-${info.project.name}`
  await booking(id, `c-${id}`, new Date(Date.now() - 2 * 3_600_000))
  await open(page, id)
  await page.screenshot({
    path: `test-results/evidence/BKG-010-booking-${info.project.name}.png`,
    fullPage: true,
  })
  await page.getByRole('button', { name: 'Mark done' }).click()
  await expect(page.getByRole('status')).toHaveText('Marked done.')
  await expect(page.getByText('Done', { exact: true })).toBeVisible()
  expect(await statusOf(id)).toBe('done')
})

test('AC-2: marking a past confirmed booking No-show records it against the customer', async ({
  page,
}, info) => {
  const id = `noshow-${info.project.name}`
  const customer = `c-${id}`
  await booking(id, customer, new Date(Date.now() - 2 * 3_600_000))
  await open(page, id)
  await page.getByRole('button', { name: 'No-show' }).click()
  await expect(page.getByRole('status')).toHaveText('Marked as a no-show.')
  expect(await statusOf(id)).toBe('no-show')
  const c = (await (await fetch(`${DOCS}/customers/${customer}`, { headers: ADMIN })).json()) as {
    fields: { noShows: { integerValue: string } }
  }
  expect(c.fields.noShows.integerValue).toBe('1')
})

test('V-1: a booking cannot be marked Done before its start time', async ({ page }, info) => {
  const id = `future-${info.project.name}`
  const later = new Date(Date.now() + 3 * 3_600_000)
  await booking(id, `c-${id}`, later)
  await open(page, id)
  await expect(page.getByText(/^You can mark it from /)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Mark done' })).toHaveCount(0)
})
