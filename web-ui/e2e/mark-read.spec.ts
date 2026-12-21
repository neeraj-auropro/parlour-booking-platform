// NTF-002 end to end on the emulators, at phone sizes: tapping an unread notification marks it read and opens the
// related booking; the bell then shows nothing new.
import { expect, test } from '@playwright/test'
import { timeLabel } from '../src/booking/availability'
import { shortDate } from '../src/booking/blocks'
import { ADMIN, DOCS, storedUser, testDay } from './support'

const DAY = testDay()
const TIME = '17:30'
const made: string[] = []

test.afterEach(async () => {
  for (const path of made.splice(0)) await fetch(`${DOCS}/${path}`, { method: 'DELETE', headers: ADMIN })
  await fetch(`${DOCS}/slots/${DAY}`, { method: 'DELETE', headers: ADMIN })
})

test('AC-1: tapping an unread notification marks it read and opens the related booking', async ({ page }) => {
  test.slow()
  const evidence = (name: string) => `test-results/evidence/NTF-002-${name}-${test.info().project.name}.png`
  // She has a booking (a guest request)…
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
  await page.getByLabel('Name').fill('Kavya')
  await page.getByLabel('Phone (WhatsApp)').fill('98765 43210')
  await page.getByRole('button', { name: 'Review booking' }).click()
  await page.getByRole('button', { name: 'Request booking' }).click()
  await expect(page.getByRole('heading', { name: 'Waiting for the parlour to confirm' })).toBeVisible()
  const id = new URL(page.url()).pathname.split('/').pop() ?? ''
  const uid = (await storedUser(page))?.uid ?? ''
  const path = `notifications/${uid}/items/${id}_suggested`
  made.push(`bookings/${id}`, `notifications/owner/items/${id}_requested`, path)

  // …and an unread notification about it in her bell (as the parlour's app would write it).
  await fetch(`${DOCS}/${path}`, {
    method: 'PATCH',
    headers: ADMIN,
    body: JSON.stringify({
      fields: {
        bookingId: { stringValue: id },
        kind: { stringValue: 'suggested' },
        date: { stringValue: DAY },
        start: { stringValue: TIME },
        at: { timestampValue: new Date().toISOString() },
        read: { booleanValue: false },
      },
    }),
  })
  const bell = page.getByRole('link', { name: /^Notifications/ })
  await expect(bell).toHaveAttribute('aria-label', 'Notifications, 1 unread')
  await bell.click()
  const unread = page.getByRole('link', { name: /The parlour suggests another time/ })
  await expect(unread).toContainText('New')
  await page.screenshot({ path: evidence('unread'), fullPage: true })

  // She taps it: her booking opens, and it is read.
  await unread.click()
  await expect(page).toHaveURL(new RegExp(`/booking/${id}$`))
  await expect(page.getByRole('heading', { name: 'Waiting for the parlour to confirm' })).toBeVisible()
  await expect(bell).toHaveAttribute('aria-label', 'Notifications')
  await expect
    .poll(async () => {
      const doc = (await (await fetch(`${DOCS}/${path}`, { headers: ADMIN })).json()) as {
        fields?: { read?: { booleanValue?: boolean } }
      }
      return doc.fields?.read?.booleanValue
    })
    .toBe(true)
  await page.screenshot({ path: evidence('opened'), fullPage: true })
  // Back in the list it no longer says New.
  await bell.click()
  await expect(page.getByRole('link', { name: /The parlour suggests another time/ })).not.toContainText('New')
  await page.screenshot({ path: evidence('read'), fullPage: true })
})
