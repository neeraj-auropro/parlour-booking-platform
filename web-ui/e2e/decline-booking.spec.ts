// BKG-008 end to end on the emulators (seeded owner and menu), at phone sizes.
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
const TIME = '18:00'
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

test('AC-1: declining with a reason reopens the slot and the customer sees the reason and a Book again button', async ({
  page,
  browser,
}) => {
  test.slow()
  // The customer requests 6:00 PM and keeps her status page open.
  await (await times(page)).getByRole('button', { name: timeLabel(TIME), exact: true }).click()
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
    // The owner declines it with a reason.
    const owner = await ownerContext.newPage()
    await owner.goto('/owner/requests')
    await owner.getByLabel('Email').fill(OWNER.email)
    await owner.getByLabel('Password').fill(OWNER.password)
    await owner.getByRole('button', { name: 'Sign in' }).click()
    await owner.getByRole('button', { name: `Decline Sneha, ${shortDate(DAY)} ${timeLabel(TIME)}` }).click()
    const dialog = owner.getByRole('dialog', { name: "Decline Sneha's request?" })
    await dialog.getByRole('radio', { name: 'The parlour is closed then' }).check()
    await owner.screenshot({
      path: `test-results/evidence/BKG-008-owner-${test.info().project.name}.png`,
      fullPage: true,
    })
    await dialog.getByRole('button', { name: 'Decline request' }).click()
    await expect(owner.getByRole('status')).toContainText(
      `Declined: Sneha, ${shortDate(DAY)} · ${timeLabel(TIME)}`,
    )

    // Her page shows the reason and Book again, without a refresh.
    await expect(page.getByRole('heading', { name: 'Request declined' })).toBeVisible()
    await expect(page.getByText('Reason: The parlour is closed then')).toBeVisible()
    await expect(page.getByRole('link', { name: 'Book again' })).toHaveAttribute('href', '/menu')
    await page.screenshot({
      path: `test-results/evidence/BKG-008-customer-${test.info().project.name}.png`,
      fullPage: true,
    })

    // The time is free again for everyone.
    const visitor = await times(await visitorContext.newPage())
    await expect(visitor.getByRole('button', { name: timeLabel(TIME), exact: true })).toBeEnabled()
  } finally {
    await ownerContext.close()
    await visitorContext.close()
  }
})
