// BKG-013 end to end on the emulators (seeded owner and menu), at phone sizes.
import { expect, test, type Browser, type Page } from '@playwright/test'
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
const FROM = '12:00'
const TO = '18:00'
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

/** She books 12:00 and the parlour confirms it; then she asks to move it to 18:00. */
async function confirmedThenAsk(page: Page) {
  await (await times(page)).getByRole('button', { name: timeLabel(FROM), exact: true }).click()
  await page.getByRole('link', { name: 'Continue' }).click()
  await page.getByLabel('Name').fill('Sneha')
  await page.getByLabel('Phone (WhatsApp)').fill('98765 43210')
  await page.getByRole('button', { name: 'Review booking' }).click()
  await page.getByRole('button', { name: 'Request booking' }).click()
  await expect(page.getByRole('heading', { name: 'Waiting for the parlour to confirm' })).toBeVisible()
  const id = new URL(page.url()).pathname.split('/').pop() ?? ''
  made.push(`bookings/${id}`)
  await fetch(`${DOCS}/bookings/${id}?updateMask.fieldPaths=status`, {
    method: 'PATCH',
    headers: ADMIN,
    body: JSON.stringify({ fields: { status: { stringValue: 'confirmed' } } }),
  })
  await expect(page.getByRole('heading', { name: "You're booked!" })).toBeVisible()
  await page.getByRole('button', { name: 'Change time' }).click()
  const dialog = page.getByRole('dialog', { name: 'Choose a new time' })
  await dialog
    .getByRole('group', { name: 'Free times' })
    .getByRole('button', { name: timeLabel(TO) })
    .click()
  await dialog.getByRole('button', { name: `Ask for ${timeLabel(TO)}` }).click()
  await expect(
    page.getByText(`You asked to move it to ${shortDate(DAY)} at ${timeLabel(TO)}. Waiting for the parlour.`),
  ).toBeVisible()
}

async function owner(browser: Browser) {
  const context = await browser.newContext({ ...test.info().project.use })
  const page = await context.newPage()
  await page.goto('/owner/requests')
  await page.getByLabel('Email').fill(OWNER.email)
  await page.getByLabel('Password').fill(OWNER.password)
  await page.getByRole('button', { name: 'Sign in' }).click()
  return { context, page }
}

test.afterEach(async () => {
  for (const path of made.splice(0)) await fetch(`${DOCS}/${path}`, { method: 'DELETE', headers: ADMIN })
  await fetch(`${DOCS}/slots/${DAY}`, { method: 'DELETE', headers: ADMIN })
})

test('AC-1: picking a new free time sends a reschedule request and keeps the original slot held', async ({
  page,
  browser,
}) => {
  test.slow()
  await confirmedThenAsk(page)
  await page.screenshot({
    path: `test-results/evidence/BKG-013-asked-${test.info().project.name}.png`,
    fullPage: true,
  })
  const visitorContext = await browser.newContext({ ...test.info().project.use })
  const o = await owner(browser)
  try {
    // While the parlour decides, both times are taken for others.
    const visitor = await times(await visitorContext.newPage())
    await expect(visitor.getByRole('button', { name: `${timeLabel(FROM)} full` })).toBeDisabled()
    await expect(visitor.getByRole('button', { name: `${timeLabel(TO)} full` })).toBeDisabled()
    // The owner approves: her booking moves.
    await o.page.getByRole('button', { name: `Approve Sneha, ${shortDate(DAY)} ${timeLabel(TO)}` }).click()
    await expect(o.page.getByRole('status')).toContainText(
      `Moved: Sneha, ${shortDate(DAY)} · ${timeLabel(TO)}`,
    )
    await expect(page.getByText(`See you on ${shortDate(DAY)} at ${timeLabel(TO)}`)).toBeVisible()
  } finally {
    await o.context.close()
    await visitorContext.close()
  }
})

test('V-1: if the owner declines the reschedule, the original confirmed booking remains as it was', async ({
  page,
  browser,
}) => {
  test.slow()
  await confirmedThenAsk(page)
  const o = await owner(browser)
  try {
    await o.page.getByRole('button', { name: `Keep Sneha at ${shortDate(DAY)} ${timeLabel(FROM)}` }).click()
    await expect(o.page.getByRole('status')).toContainText(
      `Kept: Sneha, ${shortDate(DAY)} · ${timeLabel(FROM)}`,
    )
    await expect(page.getByText(/Waiting for the parlour/)).toHaveCount(0)
    await expect(page.getByText(`See you on ${shortDate(DAY)} at ${timeLabel(FROM)}`)).toBeVisible()
    // The asked time is free again; the original stays hers.
    const day = (await (await fetch(`${DOCS}/slots/${DAY}`)).json()) as {
      fields: { holds: { mapValue: { fields: Record<string, unknown> } } }
    }
    expect(Object.keys(day.fields.holds.mapValue.fields)).toEqual([made[0].split('/')[1]])
  } finally {
    await o.context.close()
  }
})

test('cancelling while a move is pending frees both times', async ({ page }) => {
  test.slow()
  await confirmedThenAsk(page)
  await page.getByRole('button', { name: 'Cancel booking' }).click()
  await page
    .getByRole('dialog', { name: 'Cancel your booking?' })
    .getByRole('button', { name: 'Yes, cancel' })
    .click()
  await expect(page.getByRole('heading', { name: 'Booking cancelled' })).toBeVisible()
  // Neither her old time nor the one she asked for stays held.
  await expect
    .poll(async () => {
      const day = (await (await fetch(`${DOCS}/slots/${DAY}`)).json()) as {
        fields?: { holds?: { mapValue?: { fields?: Record<string, unknown> } } }
      }
      return Object.keys(day.fields?.holds?.mapValue?.fields ?? {})
    })
    .toEqual([])
})
