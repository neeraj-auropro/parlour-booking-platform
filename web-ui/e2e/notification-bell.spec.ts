// NTF-001 end to end on the emulators (seeded owner and menu), at phone sizes: a booking event shows in the bell of
// the person it concerns, with an unread count, without refreshing (AC-1) — exactly once (V-1).
import { expect, test, type Locator, type Page } from '@playwright/test'
import { timeLabel } from '../src/booking/availability'
import { shortDate } from '../src/booking/blocks'
import { ADMIN, DOCS, storedUser, testDay } from './support'

const OWNER = { email: process.env.SEED_OWNER_EMAIL ?? '', password: process.env.SEED_OWNER_PASSWORD ?? '' }
const DAY = testDay()
const TIME = '18:00'
const made: string[] = []

test.afterEach(async () => {
  for (const path of made.splice(0)) await fetch(`${DOCS}/${path}`, { method: 'DELETE', headers: ADMIN })
  await fetch(`${DOCS}/slots/${DAY}`, { method: 'DELETE', headers: ADMIN })
})

/** The unread count the bell announces ("Notifications, 3 unread"), 0 when it says just "Notifications". */
async function unread(bell: Locator): Promise<number> {
  const name = (await bell.getAttribute('aria-label')) ?? ''
  return Number(/, (\d+) unread$/.exec(name)?.[1] ?? '0')
}

/** Every item in a bell about this booking, read as the admin. */
async function itemsAbout(bell: string, bookingId: string) {
  const res = await fetch(`${DOCS}/notifications/${bell}/items?pageSize=300`, { headers: ADMIN })
  const body = (await res.json()) as {
    documents?: { name: string; fields: Record<string, { stringValue?: string } | undefined> }[]
  }
  return (body.documents ?? [])
    .filter((d) => d.fields.bookingId?.stringValue === bookingId)
    .map((d) => d.name.split('/').pop())
    .sort()
}

async function ownerSignIn(page: Page) {
  await page.goto('/owner/requests')
  await page.getByLabel('Email').fill(OWNER.email)
  await page.getByLabel('Password').fill(OWNER.password)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('heading', { name: 'Requests', level: 1 })).toBeVisible()
}

async function requestBooking(page: Page) {
  await page.goto('/menu')
  await page.getByRole('button', { name: /^Fruit facial/ }).click()
  await page.getByRole('link', { name: 'Pick a time' }).click()
  await page
    .getByRole('group', { name: 'Day' })
    .getByRole('button', { name: shortDate(DAY).split(' ').slice(0, 2).join(' ') })
    .click()
  await page
    .getByRole('group', { name: 'Free times' })
    .getByRole('button', { name: timeLabel(TIME), exact: true })
    .click()
  await page.getByRole('link', { name: 'Continue' }).click()
  await page.getByLabel('Name').fill('Meera')
  await page.getByLabel('Phone (WhatsApp)').fill('98765 43210')
  await page.getByRole('button', { name: 'Review booking' }).click()
  await page.getByRole('button', { name: 'Request booking' }).click()
  await expect(page.getByRole('heading', { name: 'Waiting for the parlour to confirm' })).toBeVisible()
  const id = new URL(page.url()).pathname.split('/').pop() ?? ''
  made.push(`bookings/${id}`, `notifications/owner/items/${id}_requested`)
  return id
}

test("AC-1: a booking event appears in that person's bell with an unread count, without refreshing", async ({
  page,
  browser,
}) => {
  test.slow()
  const evidence = (name: string) => `test-results/evidence/NTF-001-${name}-${test.info().project.name}.png`
  // The owner has her phone open on Requests.
  const ownerContext = await browser.newContext({ ...test.info().project.use })
  try {
    const owner = await ownerContext.newPage()
    await ownerSignIn(owner)
    const ownerBell = owner.getByRole('link', { name: /^Notifications/ })
    await expect(ownerBell).toHaveAttribute('aria-busy', 'false')
    const before = await unread(ownerBell)

    // A customer requests a booking: the owner's bell counts it at once (no reload).
    const id = await requestBooking(page)
    await expect.poll(() => unread(ownerBell)).toBe(before + 1)
    await owner.screenshot({ path: evidence('owner-bell'), fullPage: true })
    await ownerBell.click()
    await expect(owner.getByRole('heading', { name: 'Notifications', level: 1 })).toBeVisible()
    const top = owner.getByRole('listitem').first()
    await expect(top).toContainText('New booking request')
    await expect(top).toContainText(`${shortDate(DAY)} · ${timeLabel(TIME)}`)
    await owner.screenshot({ path: evidence('owner-list'), fullPage: true })

    // Her bell is empty until the owner confirms; then it shows 1 unread, on the page she already has open.
    const customerBell = page.getByRole('link', { name: /^Notifications/ })
    await expect(customerBell).toHaveAttribute('aria-busy', 'false')
    await expect(customerBell).toHaveAttribute('aria-label', 'Notifications')
    const uid = (await storedUser(page))?.uid ?? ''
    made.push(`notifications/${uid}/items/${id}_confirmed`)
    await owner.goto('/owner/requests')
    await owner.getByRole('button', { name: `Confirm Meera, ${shortDate(DAY)} ${timeLabel(TIME)}` }).click()
    await expect(owner.getByRole('status')).toContainText('Confirmed: Meera')
    await expect(customerBell).toHaveAttribute('aria-label', 'Notifications, 1 unread')
    await page.screenshot({ path: evidence('customer-bell'), fullPage: true })
    await customerBell.click()
    await expect(page.getByRole('listitem')).toHaveCount(1)
    await expect(page.getByRole('listitem')).toContainText('Your booking is confirmed')
    await page.screenshot({ path: evidence('customer-list'), fullPage: true })
    await page.getByRole('link', { name: /Your booking is confirmed/ }).click()
    await expect(page.getByRole('heading', { name: "You're booked!" })).toBeVisible()

    // V-1: exactly one item per affected person for each change, and none to the one who acted.
    expect(await itemsAbout('owner', id)).toEqual([`${id}_requested`])
    expect(await itemsAbout(uid, id)).toEqual([`${id}_confirmed`])
  } finally {
    await ownerContext.close()
  }
})

test('V-1: cancelling tells the owner exactly once; the customer who cancelled gets nothing', async ({
  page,
}) => {
  test.slow()
  const id = await requestBooking(page)
  const uid = (await storedUser(page))?.uid ?? ''
  made.push(`notifications/owner/items/${id}_cancelled`)
  await page.getByRole('button', { name: 'Cancel booking' }).click()
  await page
    .getByRole('dialog', { name: 'Cancel your booking?' })
    .getByRole('button', { name: 'Yes, cancel' })
    .click()
  await expect(page.getByRole('heading', { name: 'Booking cancelled' })).toBeVisible()
  await expect.poll(() => itemsAbout('owner', id)).toEqual([`${id}_cancelled`, `${id}_requested`])
  expect(await itemsAbout(uid, id)).toEqual([])
  const bell = page.getByRole('link', { name: /^Notifications/ })
  await expect(bell).toHaveAttribute('aria-busy', 'false')
  await expect(bell).toHaveAttribute('aria-label', 'Notifications')
})
