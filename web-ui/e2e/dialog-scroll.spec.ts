// Audit 29 Dec, findings 3 and 13: a dialog taller than the screen scrolls, so its last time and its buttons can
// always be reached (the page behind it doesn't scroll while it is open), and a bottom sheet keeps the content width
// on a wide screen (an iPad) instead of stretching edge to edge.
import { expect, test, type Page } from '@playwright/test'
import { timeLabel } from '../src/booking/availability'
import { shortDate } from '../src/booking/blocks'
import { ADMIN, DOCS, testDay } from './support'

const OWNER = { email: process.env.SEED_OWNER_EMAIL ?? '', password: process.env.SEED_OWNER_PASSWORD ?? '' }
const DAY = testDay() // open all afternoon and evening, so the owner's time grid is long
const ASKED = '16:00'
const made: string[] = []

async function requestAt(page: Page) {
  await page.goto('/menu')
  await page.getByRole('button', { name: /^Fruit facial/ }).click()
  await page.getByRole('link', { name: 'Pick a time' }).click()
  await page
    .getByRole('group', { name: 'Day' })
    .getByRole('button', { name: shortDate(DAY), exact: true })
    .click()
  await page
    .getByRole('group', { name: 'Free times' })
    .getByRole('button', { name: timeLabel(ASKED), exact: true })
    .click()
  await page.getByRole('link', { name: 'Continue' }).click()
  await page.getByLabel('Name').fill('Sneha')
  await page.getByLabel('Phone (WhatsApp)').fill('98765 43210')
  await page.getByRole('button', { name: 'Review booking' }).click()
  await page.getByRole('button', { name: 'Request booking' }).click()
  await expect(page.getByRole('heading', { name: 'Waiting for the parlour to confirm' })).toBeVisible()
  made.push(`bookings/${new URL(page.url()).pathname.split('/').pop() ?? ''}`)
}

test.afterEach(async () => {
  for (const path of made.splice(0)) await fetch(`${DOCS}/${path}`, { method: 'DELETE', headers: ADMIN })
  await fetch(`${DOCS}/slots/${DAY}`, { method: 'DELETE', headers: ADMIN })
})

test('a dialog taller than a short phone screen scrolls: its last time and its buttons can be reached', async ({
  page,
  browser,
}) => {
  test.slow()
  await requestAt(page)
  const ownerContext = await browser.newContext({
    ...test.info().project.use,
    viewport: { width: 360, height: 600 },
  })
  try {
    const owner = await ownerContext.newPage()
    await owner.goto('/owner/requests')
    await owner.getByLabel('Email').fill(OWNER.email)
    await owner.getByLabel('Password').fill(OWNER.password)
    await owner.getByRole('button', { name: 'Sign in' }).click()
    await owner
      .getByRole('button', { name: `Suggest another time for Sneha, ${shortDate(DAY)} ${timeLabel(ASKED)}` })
      .click()
    const dialog = owner.getByRole('dialog', { name: 'Suggest another time to Sneha' })
    const last = dialog.getByRole('group', { name: 'Free times' }).getByRole('button').last()
    await expect(last).toBeVisible()
    // The grid is longer than the screen (the point of the test).
    expect(await owner.evaluate("document.querySelector('[role=dialog]').scrollHeight")).toBeGreaterThan(600)
    // ...and the panel itself is what scrolls (not the page behind, which is locked).
    expect(
      await owner.evaluate("(d => d.scrollHeight - d.clientHeight)(document.querySelector('[role=dialog]'))"),
    ).toBeGreaterThan(0)
    await last.scrollIntoViewIfNeeded()
    await expect(last).toBeInViewport({ ratio: 1 })
    await last.click()
    const suggest = dialog.getByRole('button', { name: /^Suggest / })
    await suggest.scrollIntoViewIfNeeded()
    await expect(suggest).toBeInViewport({ ratio: 1 })
    // Close is back in reach too, after scrolling back up.
    const close = dialog.getByRole('button', { name: 'Close' })
    await close.scrollIntoViewIfNeeded()
    await expect(close).toBeInViewport({ ratio: 1 })
  } finally {
    await ownerContext.close()
  }
})

test('a bottom sheet keeps the content width on a wide screen (iPad)', async ({ browser }, info) => {
  // The one bottom sheet today is the iPhone/iPad "Add to home screen" steps (CX-013), shown only on Apple Safari.
  test.skip(info.project.name !== 'iphone', 'Apple Safari only')
  const context = await browser.newContext({ ...info.project.use, viewport: { width: 1024, height: 768 } })
  try {
    const page = await context.newPage()
    await page.goto('/')
    await page
      .getByRole('region', { name: 'Add to home screen' })
      .getByRole('button', { name: 'Install' })
      .click()
    const sheet = page.getByRole('dialog', { name: 'Add to your home screen' })
    await expect(sheet).toBeVisible()
    const box = await sheet.boundingBox()
    expect(box?.width).toBeLessThanOrEqual(400)
    // still a bottom sheet: anchored to the bottom edge (within a pixel)
    expect(Math.abs((box?.y ?? 0) + (box?.height ?? 0) - 768)).toBeLessThanOrEqual(1)
    // centred: equal space on both sides (within a pixel)
    expect(Math.abs((box?.x ?? 0) * 2 + (box?.width ?? 0) - 1024)).toBeLessThanOrEqual(1)
  } finally {
    await context.close()
  }
})
