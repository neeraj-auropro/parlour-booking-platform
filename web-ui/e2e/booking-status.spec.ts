// CX-009 end to end on the emulators (seeded menu and hours), at phone sizes.
import { expect, test, type Page } from '@playwright/test'
import { timeLabel } from '../src/booking/availability'
import { shortDate } from '../src/booking/blocks'
import { ADMIN, DOCS, testDay } from './support'

const DAY = testDay()
const made: string[] = []

test.afterEach(async () => {
  for (const path of made.splice(0)) await fetch(`${DOCS}/${path}`, { method: 'DELETE', headers: ADMIN })
  await fetch(`${DOCS}/slots/${DAY}`, { method: 'DELETE', headers: ADMIN })
})

/** Changes her booking as the server would (the owner's app or the expiry job), outside her browser. */
async function serverSets(id: string, fields: Record<string, unknown>) {
  const mask = Object.keys(fields)
    .map((f) => `updateMask.fieldPaths=${f}`)
    .join('&')
  const res = await fetch(`${DOCS}/bookings/${id}?${mask}`, {
    method: 'PATCH',
    headers: ADMIN,
    body: JSON.stringify({ fields }),
  })
  expect(res.ok).toBe(true)
}

const current = (page: Page) => page.getByRole('list', { name: 'Progress' }).locator('[aria-current="step"]')
const chip = (page: Page) => page.getByRole('status', { name: 'Booking status' })

test('AC-1: her status page updates live as the booking changes', async ({ page }, info) => {
  test.slow()
  const shot = (name: string) =>
    page.screenshot({ path: `test-results/evidence/CX-009-${name}-${info.project.name}.png`, fullPage: true })
  await page.goto('/menu')
  await page.getByRole('button', { name: /^Fruit facial/ }).click()
  await page.getByRole('link', { name: 'Pick a time' }).click()
  await page
    .getByRole('group', { name: 'Day' })
    .getByRole('button', { name: shortDate(DAY).split(' ').slice(0, 2).join(' ') })
    .click()
  await page
    .getByRole('group', { name: 'Free times' })
    .getByRole('button', { name: timeLabel('15:00'), exact: true })
    .click()
  await page.getByRole('link', { name: 'Continue' }).click()
  await page.getByLabel('Name').fill('Meena')
  await page.getByLabel('Phone (WhatsApp)').fill('98765 43210')
  await page.getByRole('button', { name: 'Review booking' }).click()
  await page.getByRole('button', { name: 'Request booking' }).click()

  // Requested.
  await expect(page.getByRole('heading', { name: 'Waiting for the parlour to confirm' })).toBeVisible()
  const id = new URL(page.url()).pathname.split('/').pop() ?? ''
  made.push(`bookings/${id}`)
  // No console errors while her status page follows the booking (§9; as owner-sign-in.spec.ts). Collected from
  // here on: Windows' local WebKit logs a known network message on the request write itself (BKG-006 review).
  const noise: string[] = []
  page.on('console', (m) => {
    if (m.type() === 'error') noise.push(m.text())
  })
  await expect(chip(page)).toHaveText('Status: Requested')
  await expect(page.getByText(`${shortDate(DAY)} · ${timeLabel('15:00')} · Parlour`)).toBeVisible()
  await expect(current(page)).toHaveText('Waiting for Parlour')
  await expect(page.getByRole('link', { name: 'Message the parlour on WhatsApp' })).toHaveAttribute(
    'href',
    /^https:\/\/wa\.me\/919000000000\?text=/,
  )
  await expect(page.getByRole('button', { name: 'Cancel booking' })).toBeVisible()
  await shot('requested')
  // A marker that a reload would wipe.
  await page.evaluate(() => {
    ;(globalThis as unknown as { stayed: boolean }).stayed = true
  })

  // The parlour suggests 4:00 PM instead.
  await serverSets(id, {
    status: { stringValue: 'suggested' },
    suggestedDate: { stringValue: DAY },
    suggestedStart: { stringValue: '16:00' },
    suggestedAt: { timestampValue: new Date().toISOString() },
  })
  await expect(page.getByRole('heading', { name: 'The parlour suggests another time' })).toBeVisible()
  await expect(chip(page)).toHaveText('Status: Suggested')
  await expect(current(page)).toHaveText('Parlour suggested another time')
  await expect(page.getByRole('button', { name: `Accept ${timeLabel('16:00')}` })).toBeVisible()
  await shot('suggested')

  // Confirmed (at the suggested time).
  await serverSets(id, { status: { stringValue: 'confirmed' }, start: { stringValue: '16:00' } })
  await expect(page.getByRole('heading', { name: "You're booked!" })).toBeVisible()
  await expect(chip(page)).toHaveText('Status: Confirmed')
  await expect(page.getByText(`${shortDate(DAY)} · ${timeLabel('16:00')} · Parlour`)).toBeVisible()
  await expect(current(page)).toHaveText('Confirmed')
  await expect(page.getByRole('link', { name: 'Add to calendar' })).toHaveAttribute(
    'href',
    /^data:text\/calendar/,
  )
  await expect(page.getByRole('button', { name: 'Change time' })).toBeVisible()
  await shot('confirmed')
  await page.emulateMedia({ colorScheme: 'dark' })
  await shot('confirmed-dark')
  await page.emulateMedia({ colorScheme: 'light' })
  const phone = page.viewportSize()
  await page.setViewportSize({ width: 1024, height: 900 }) // tablet / laptop (C-013)
  await shot('confirmed-tablet')
  if (phone) await page.setViewportSize(phone)

  // Declined, from the owner's side: only Book again is left.
  await serverSets(id, {
    status: { stringValue: 'declined' },
    declineReason: { stringValue: 'Closed early' },
  })
  await expect(chip(page)).toHaveText('Status: Declined')
  await expect(current(page)).toHaveText('Declined by Parlour')
  await expect(page.getByRole('link', { name: 'Book again' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Add to calendar' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Cancel booking' })).toHaveCount(0)
  await shot('declined')
  // All of it happened on the same page, without a reload.
  expect(await page.evaluate(() => (globalThis as unknown as { stayed?: boolean }).stayed)).toBe(true)
  expect(noise).toEqual([])
})
