// BKG-003 end to end on the emulators: menu → time → details → Review & request → waiting page, with the booking
// read back from Firestore (seeded menu; seeded rules: notice 2 h, expiry 4 h).
import { expect, test, type Page } from '@playwright/test'
import { timeLabel } from '../src/booking/availability'
import { shortDate } from '../src/booking/blocks'
import { parlourDate } from '../src/booking/slots'
import { ADMIN, DOCS } from './support'

// 3 or 4 days ahead, never a Tuesday (the seeded weekly day off), whatever time the test runs.
const DAY =
  [3, 4]
    .map((n) => parlourDate(new Date(Date.now() + n * 86_400_000)))
    .find((d) => new Date(`${d}T00:00:00Z`).getUTCDay() !== 2) ?? ''

interface Value {
  stringValue?: string
  integerValue?: string
  arrayValue?: { values?: unknown[] }
}
interface Doc {
  name: string
  fields: Record<string, Value>
}

async function bookingsOn(date: string): Promise<Doc[]> {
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
  const rows = (await res.json()) as { document?: Doc }[]
  return rows.flatMap((r) => (r.document ? [r.document] : []))
}

async function reachReview(page: Page) {
  await page.goto('/menu')
  await page.getByRole('button', { name: /^Fruit facial/ }).click()
  await page.getByRole('link', { name: 'Pick a time' }).click()
  await page
    .getByRole('group', { name: 'Day' })
    .getByRole('button', { name: shortDate(DAY).split(' ').slice(0, 2).join(' ') })
    .click()
  const free = page.getByRole('group', { name: 'Free times' })
  const first = free.getByRole('button', { disabled: false }).first()
  const label = (await first.textContent()) ?? ''
  await first.click()
  await page.getByRole('link', { name: 'Continue' }).click()
  await page.getByLabel('Name').fill('Sneha')
  await page.getByLabel('Phone (WhatsApp)').fill('98765 43210')
  await page.getByLabel('Note for the parlour (optional)').fill('sensitive skin')
  await page.getByRole('button', { name: 'Review booking' }).click()
  await expect(page.getByRole('heading', { name: 'Review & request' })).toBeVisible()
  return label.trim()
}

test.afterEach(async () => {
  for (const d of await bookingsOn(DAY))
    await fetch(`${DOCS}/${d.name.split('/documents/')[1]}`, { method: 'DELETE', headers: ADMIN })
  await fetch(`${DOCS}/slots/${DAY}`, { method: 'DELETE', headers: ADMIN }) // their holds (BKG-004)
})

test('AC-1: a request creates a booking with status Requested and shows that it is waiting for confirmation', async ({
  page,
}) => {
  test.slow()
  const time = await reachReview(page)
  await expect(page.getByText(`${shortDate(DAY)} · ${time}`)).toBeVisible()
  await expect(page.getByText(/The parlour answers within 4 hours/)).toBeVisible()
  await page.screenshot({
    path: `test-results/evidence/BKG-003-review-${test.info().project.name}.png`,
    fullPage: true,
  })
  await page.getByRole('button', { name: 'Request booking' }).click()
  await expect(page.getByRole('heading', { name: 'Waiting for the parlour to confirm' })).toBeVisible()
  await expect(page.getByText(/The parlour will answer by/)).toBeVisible()
  await page.screenshot({
    path: `test-results/evidence/BKG-003-waiting-${test.info().project.name}.png`,
    fullPage: true,
  })
  const [saved] = await bookingsOn(DAY)
  expect(saved.fields.status.stringValue).toBe('requested')
  expect(saved.fields.note.stringValue).toBe('sensitive skin')
  expect(timeLabel(saved.fields.start.stringValue ?? '')).toBe(time)
})

test('V-1: tapping the button twice creates one booking, not two', async ({ page }) => {
  test.slow()
  await reachReview(page)
  await page.getByRole('button', { name: 'Request booking' }).dblclick()
  await expect(page.getByRole('heading', { name: 'Waiting for the parlour to confirm' })).toBeVisible()
  expect(await bookingsOn(DAY)).toHaveLength(1)
})

test('V-2: the price and services are stored on the booking at request time', async ({ page }) => {
  test.slow()
  await reachReview(page)
  await page.getByRole('button', { name: 'Request booking' }).click()
  await expect(page.getByRole('heading', { name: 'Waiting for the parlour to confirm' })).toBeVisible()
  const [saved] = await bookingsOn(DAY)
  // Exactly the seeded menu entry, copied onto the booking: Fruit facial, 60 minutes, ₹900.
  const items = (saved.fields.items.arrayValue?.values ?? []) as {
    mapValue: { fields: Record<string, Value> }
  }[]
  expect(items).toHaveLength(1)
  const item = items[0].mapValue.fields
  expect(item.kind.stringValue).toBe('service')
  expect(item.name.stringValue).toBe('Fruit facial')
  expect(item.minutes.integerValue).toBe('60')
  expect(item.price.integerValue).toBe('900')
  expect(saved.fields.minutes.integerValue).toBe('60')
  expect(saved.fields.totalPrice.integerValue).toBe('900')
  await expect(page.getByText('Fruit facial')).toBeVisible()
})

test('a link to a booking that does not exist, or is not hers, says so', async ({ page }) => {
  await page.goto('/book/details')
  await page.getByLabel('Name').fill('Sneha')
  await page.getByLabel('Phone (WhatsApp)').fill('98765 43210')
  await page.getByRole('button', { name: 'Review booking' }).click()
  await page.goto('/booking/not-a-real-booking')
  await expect(page.getByRole('heading', { name: 'Booking not found' })).toBeVisible()
})
