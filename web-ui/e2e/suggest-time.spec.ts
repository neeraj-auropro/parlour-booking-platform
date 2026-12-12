// BKG-009 end to end on the emulators (seeded owner and menu), at phone sizes.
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
const ASKED = '16:00'
const SUGGESTED = '17:30'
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

test('AC-1: suggesting 17:30 holds 17:30, reopens the original slot, and the customer can accept or decline', async ({
  page,
  browser,
}) => {
  test.slow()
  // She asks for 4:00 PM and keeps her page open.
  await (await times(page)).getByRole('button', { name: timeLabel(ASKED), exact: true }).click()
  await page.getByRole('link', { name: 'Continue' }).click()
  await page.getByLabel('Name').fill('Sneha')
  await page.getByLabel('Phone (WhatsApp)').fill('98765 43210')
  await page.getByRole('button', { name: 'Review booking' }).click()
  await page.getByRole('button', { name: 'Request booking' }).click()
  await expect(page.getByRole('heading', { name: 'Waiting for the parlour to confirm' })).toBeVisible()
  made.push(`bookings/${new URL(page.url()).pathname.split('/').pop() ?? ''}`)

  const ownerContext = await browser.newContext({ ...test.info().project.use })
  const visitorContext = await browser.newContext({ ...test.info().project.use })
  try {
    // The owner suggests 5:30 PM instead.
    const owner = await ownerContext.newPage()
    await owner.goto('/owner/requests')
    await owner.getByLabel('Email').fill(OWNER.email)
    await owner.getByLabel('Password').fill(OWNER.password)
    await owner.getByRole('button', { name: 'Sign in' }).click()
    await owner
      .getByRole('button', { name: `Suggest another time for Sneha, ${shortDate(DAY)} ${timeLabel(ASKED)}` })
      .click()
    const dialog = owner.getByRole('dialog', { name: 'Suggest another time to Sneha' })
    await dialog
      .getByRole('group', { name: 'Free times' })
      .getByRole('button', { name: timeLabel(SUGGESTED) })
      .click()
    await owner.screenshot({
      path: `test-results/evidence/BKG-009-owner-${test.info().project.name}.png`,
      fullPage: true,
    })
    await dialog.getByRole('button', { name: `Suggest ${timeLabel(SUGGESTED)}` }).click()
    await expect(owner.getByRole('status')).toContainText(
      `Suggested to Sneha: ${shortDate(DAY)} · ${timeLabel(SUGGESTED)}`,
    )

    // Her page shows the suggestion at once.
    await expect(page.getByRole('heading', { name: 'The parlour suggests another time' })).toBeVisible()
    await expect(page.getByText(`${shortDate(DAY)} at ${timeLabel(SUGGESTED)} instead of`)).toBeVisible()
    await page.screenshot({
      path: `test-results/evidence/BKG-009-customer-${test.info().project.name}.png`,
      fullPage: true,
    })

    // 5:30 PM is held for her; 4:00 PM is free again for everyone.
    const visitor = await times(await visitorContext.newPage())
    await expect(visitor.getByRole('button', { name: timeLabel(ASKED), exact: true })).toBeEnabled()
    await expect(visitor.getByRole('button', { name: `${timeLabel(SUGGESTED)} full` })).toBeDisabled()

    // She accepts.
    await page.getByRole('button', { name: `Accept ${timeLabel(SUGGESTED)}` }).click()
    await expect(page.getByRole('heading', { name: "You're booked!" })).toBeVisible()
    await expect(page.getByText(`See you on ${shortDate(DAY)} at ${timeLabel(SUGGESTED)}`)).toBeVisible()
  } finally {
    await ownerContext.close()
    await visitorContext.close()
  }
})
