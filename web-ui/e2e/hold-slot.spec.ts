// BKG-004 end to end on the emulators: one customer's request holds its time for everyone else, live.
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
const TIME = '16:00'

async function openTimes(page: Page) {
  await page.goto('/menu')
  await page.getByRole('button', { name: /^Fruit facial/ }).click()
  await page.getByRole('link', { name: 'Pick a time' }).click()
  await page
    .getByRole('group', { name: 'Day' })
    .getByRole('button', { name: shortDate(DAY).split(' ').slice(0, 2).join(' ') })
    .click()
  return page.getByRole('group', { name: 'Free times' })
}

let created = ''
test.afterEach(async () => {
  await fetch(`${DOCS}/slots/${DAY}`, { method: 'DELETE', headers: ADMIN })
  if (created) await fetch(`${DOCS}/bookings/${created}`, { method: 'DELETE', headers: ADMIN })
  created = ''
})

test('AC-1: a Requested booking at 16:00 makes 16:00 unavailable to everyone else', async ({
  page,
  browser,
}) => {
  test.slow()
  // Someone else is already looking at the same day.
  const other = await browser.newContext({ ...test.info().project.use })
  const visiting = await browser.newContext({ ...test.info().project.use })
  try {
    const theirTimes = await openTimes(await other.newPage())
    await expect(theirTimes.getByRole('button', { name: timeLabel(TIME), exact: true })).toBeEnabled()

    // She requests 16:00.
    const free = await openTimes(page)
    await free.getByRole('button', { name: timeLabel(TIME), exact: true }).click()
    await page.getByRole('link', { name: 'Continue' }).click()
    await page.getByLabel('Name').fill('Sneha')
    await page.getByLabel('Phone (WhatsApp)').fill('98765 43210')
    await page.getByRole('button', { name: 'Review booking' }).click()
    await page.getByRole('button', { name: 'Request booking' }).click()
    await expect(page.getByRole('heading', { name: 'Waiting for the parlour to confirm' })).toBeVisible()
    created = new URL(page.url()).pathname.split('/').pop() ?? ''

    // The other customer's screen greys 16:00 out without a refresh, and a new visitor sees it taken too.
    await expect(theirTimes.getByRole('button', { name: `${timeLabel(TIME)} full` })).toBeDisabled()
    const visitor = await openTimes(await visiting.newPage())
    await expect(visitor.getByRole('button', { name: `${timeLabel(TIME)} full` })).toBeDisabled()
  } finally {
    await other.close()
    await visiting.close()
  }
})
