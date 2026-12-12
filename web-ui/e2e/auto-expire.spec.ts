// BKG-011 end to end on the emulators: a request the parlour didn't answer expires (the Worker's job, run here
// against the emulator) and the customer, page still open, is invited to book again.
import { expect, test, type Page } from '@playwright/test'
import { expireRequests, firestoreRest } from '../src/shared/expireRequests'
import { timeLabel } from '../src/booking/availability'
import { shortDate } from '../src/booking/blocks'
import { parlourDate } from '../src/booking/slots'
import { ADMIN, DOCS } from './support'

// 3 or 4 days ahead, never a Tuesday (the seeded weekly day off).
const DAY =
  [3, 4]
    .map((n) => parlourDate(new Date(Date.now() + n * 86_400_000)))
    .find((d) => new Date(`${d}T00:00:00Z`).getUTCDay() !== 2) ?? ''
const TIME = '15:00'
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

test.afterEach(async () => {
  for (const path of made.splice(0)) await fetch(`${DOCS}/${path}`, { method: 'DELETE', headers: ADMIN })
  await fetch(`${DOCS}/slots/${DAY}`, { method: 'DELETE', headers: ADMIN })
})

test('AC-1: a request older than the expiry setting becomes Expired, the slot reopens, and the customer is invited to book again', async ({
  page,
  browser,
}) => {
  test.slow()
  await (await times(page)).getByRole('button', { name: timeLabel(TIME), exact: true }).click()
  await page.getByRole('link', { name: 'Continue' }).click()
  await page.getByLabel('Name').fill('Sneha')
  await page.getByLabel('Phone (WhatsApp)').fill('98765 43210')
  await page.getByRole('button', { name: 'Review booking' }).click()
  await page.getByRole('button', { name: 'Request booking' }).click()
  await expect(page.getByRole('heading', { name: 'Waiting for the parlour to confirm' })).toBeVisible()
  const id = new URL(page.url()).pathname.split('/').pop() ?? ''
  made.push(`bookings/${id}`)

  // Five hours later by the server's clock, with nobody answering, the job runs.
  const fs = firestoreRest({ base: DOCS, token: () => Promise.resolve('owner') })
  expect((await expireRequests(fs, new Date(Date.now() + 5 * 3_600_000))).expired).toContain(id)

  await expect(page.getByRole('heading', { name: 'Request expired' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Book again' })).toBeVisible()
  await page.screenshot({
    path: `test-results/evidence/BKG-011-expired-${test.info().project.name}.png`,
    fullPage: true,
  })
  // The time is free again.
  const visitor = await browser.newContext({ ...test.info().project.use })
  try {
    const free = await times(await visitor.newPage())
    await expect(free.getByRole('button', { name: timeLabel(TIME), exact: true })).toBeEnabled()
  } finally {
    await visitor.close()
  }
})
