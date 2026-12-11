// BKG-012 end to end on the emulators (seeded menu and settings), at phone sizes.
import { expect, test, type Page } from '@playwright/test'
import { timeLabel } from '../src/booking/availability'
import { shortDate } from '../src/booking/blocks'
import { parlourDate } from '../src/booking/slots'
import { ADMIN, DOCS } from './support'

// 3 or 4 days ahead, never a Tuesday (the seeded weekly day off).
const DAY =
  [3, 4]
    .map((n) => parlourDate(new Date(Date.now() + n * 86_400_000)))
    .find((d) => new Date(`${d}T00:00:00Z`).getUTCDay() !== 2) ?? ''
const TIME = '19:00'
const made: string[] = []

async function times(page: Page) {
  await page.goto('/menu')
  await page.getByRole('button', { name: /^Fruit facial/ }).click()
  await page.getByRole('link', { name: 'Pick a time' }).click()
  await page
    .getByRole('group', { name: 'Day' })
    .getByRole('button', { name: shortDate(DAY).split(' ').slice(0, 2).join(' ') })
    .click()
  return page.getByRole('group', { name: 'Free times' })
}

async function request(page: Page) {
  await (await times(page)).getByRole('button', { name: timeLabel(TIME), exact: true }).click()
  await page.getByRole('link', { name: 'Continue' }).click()
  await page.getByLabel('Name').fill('Sneha')
  await page.getByLabel('Phone (WhatsApp)').fill('98765 43210')
  await page.getByRole('button', { name: 'Review booking' }).click()
  await page.getByRole('button', { name: 'Request booking' }).click()
  await expect(page.getByRole('heading', { name: 'Waiting for the parlour to confirm' })).toBeVisible()
  const id = new URL(page.url()).pathname.split('/').pop() ?? ''
  made.push(`bookings/${id}`)
  return id
}

test.afterEach(async () => {
  for (const path of made.splice(0)) await fetch(`${DOCS}/${path}`, { method: 'DELETE', headers: ADMIN })
  await fetch(`${DOCS}/slots/${DAY}`, { method: 'DELETE', headers: ADMIN })
})

test('AC-1: cancelling a booking more than the cutoff away makes it Cancelled and reopens the slot', async ({
  page,
  browser,
}) => {
  test.slow()
  await request(page)
  await page.getByRole('button', { name: 'Cancel booking' }).click()
  await page.screenshot({
    path: `test-results/evidence/BKG-012-ask-${test.info().project.name}.png`,
    fullPage: true,
  })
  await page
    .getByRole('dialog', { name: 'Cancel your booking?' })
    .getByRole('button', { name: 'Yes, cancel' })
    .click()
  await expect(page.getByRole('heading', { name: 'Booking cancelled' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Book again' })).toBeVisible()
  // The time is free again for everyone.
  const visitor = await browser.newContext({ ...test.info().project.use })
  try {
    const free = await times(await visitor.newPage())
    await expect(free.getByRole('button', { name: timeLabel(TIME), exact: true })).toBeEnabled()
  } finally {
    await visitor.close()
  }
})

test("AC-2: inside the cutoff she is shown the parlour's phone number to call instead", async ({ page }) => {
  test.slow()
  const id = await request(page)
  // The parlour confirmed it, and it is now two hours away (inside the 3-hour cut-off).
  const soon = new Date(Date.now() + 2 * 3_600_000)
  await fetch(
    `${DOCS}/bookings/${id}?updateMask.fieldPaths=status&updateMask.fieldPaths=date&updateMask.fieldPaths=start`,
    {
      method: 'PATCH',
      headers: ADMIN,
      body: JSON.stringify({
        fields: {
          status: { stringValue: 'confirmed' },
          date: { stringValue: parlourDate(soon) },
          start: {
            stringValue: soon.toLocaleTimeString('en-GB', {
              timeZone: 'Asia/Kolkata',
              hour: '2-digit',
              minute: '2-digit',
              hourCycle: 'h23',
            }),
          },
        },
      }),
    },
  )
  await expect(page.getByRole('heading', { name: "You're booked!" })).toBeVisible()
  await expect(page.getByText(/can't be cancelled here\. Please call the parlour:/)).toBeVisible()
  await expect(page.getByRole('link', { name: /^Call / })).toHaveAttribute('href', /^tel:\+?\d+$/)
  await expect(page.getByRole('button', { name: 'Cancel booking' })).toHaveCount(0)
  await page.screenshot({
    path: `test-results/evidence/BKG-012-call-${test.info().project.name}.png`,
    fullPage: true,
  })
})
