// CX-013 for live lists (follow-up to PR 134, which fixed the menu): offline, Firestore answers from the phone's
// empty cache, and My bookings must not say "No bookings yet" — she sees "Couldn't load", and her bookings once the
// phone is back online. On the emulators (seeded menu and hours), at phone sizes.
import { expect, test } from '@playwright/test'
import { timeLabel } from '../src/booking/availability'
import { shortDate } from '../src/booking/blocks'
import { ADMIN, DOCS, storedUser, testDay } from './support'

const DAY = testDay()
const made: string[] = []
// Every test first signs a guest in through the booking steps; late in a full Windows run WebKit is slow.
test.describe.configure({ timeout: 180_000 })

test.afterEach(async ({ context }) => {
  await context.setOffline(false)
  for (const path of made.splice(0)) await fetch(`${DOCS}/${path}`, { method: 'DELETE', headers: ADMIN })
})

const inTenDays = new Date(Date.now() + 10 * 86_400_000).toLocaleDateString('en-CA', {
  timeZone: 'Asia/Kolkata',
})

test('offline: My bookings says it could not load (never "No bookings yet"), then shows her bookings when back online', async ({
  page,
  context,
}, info) => {
  // A guest session on this phone: she picks a service and a time and gives her details (ACC-003).
  await page.goto('/menu')
  await page.getByRole('button', { name: /^Upper lip/ }).click()
  await page.getByRole('link', { name: 'Pick a time' }).click()
  await page
    .getByRole('group', { name: 'Day' })
    .getByRole('button', { name: shortDate(DAY).split(' ').slice(0, 2).join(' ') })
    .click()
  await page
    .getByRole('group', { name: 'Free times' })
    .getByRole('button', { name: timeLabel('12:00'), exact: true })
    .click()
  await page.getByRole('link', { name: 'Continue' }).click()
  await page.getByLabel('Name').fill('Meena')
  await page.getByLabel('Phone (WhatsApp)').fill('98765 43210')
  await page.getByRole('button', { name: 'Review booking' }).click()
  await expect(page.getByRole('button', { name: 'Request booking' })).toBeVisible()
  const me = (await storedUser(page))?.uid ?? ''
  expect(me).not.toBe('')

  // On the server she has a booking; this phone has never read her bookings, so its cache has none.
  const id = `offline-${info.project.name}`
  made.push(`bookings/${id}`)
  const saved = await fetch(`${DOCS}/bookings/${id}`, {
    method: 'PATCH',
    headers: ADMIN,
    body: JSON.stringify({
      fields: {
        customerId: { stringValue: me },
        status: { stringValue: 'confirmed' },
        date: { stringValue: inTenDays },
        start: { stringValue: '11:00' },
        minutes: { integerValue: '60' },
        items: {
          arrayValue: {
            values: [
              {
                mapValue: {
                  fields: {
                    kind: { stringValue: 'service' },
                    id: { stringValue: 's9' },
                    name: { stringValue: 'Hair spa' },
                    minutes: { integerValue: '60' },
                    price: { integerValue: '700' },
                  },
                },
              },
            ],
          },
        },
        totalPrice: { integerValue: '700' },
        note: { stringValue: '' },
        expiryHours: { integerValue: '4' },
        createdAt: { timestampValue: new Date().toISOString() },
      },
    }),
  })
  expect(saved.ok).toBe(true)

  // The installed app keeps its code in the service worker; the dev server here does not, so load the My bookings
  // screen's code now — without opening it, so her bookings are still never read on this phone.
  await page.evaluate(async (url) => {
    await import(/* @vite-ignore */ url)
  }, new URL('/src/booking/MyBookings.tsx', page.url()).href)
  await context.setOffline(true)
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Bookings' }).click()
  await expect(page.getByText("Couldn't load your bookings. Check your connection.")).toBeVisible()
  await expect(page.getByRole('heading', { name: 'No bookings yet' })).toHaveCount(0)
  await page.screenshot({ path: `test-results/evidence/CX-013-bookings-offline-${info.project.name}.png` })

  // Back online, the server's answer replaces the error by itself.
  await context.setOffline(false)
  await expect(page.getByRole('region', { name: 'Upcoming' })).toContainText('Hair spa', { timeout: 30_000 })
  await expect(page.getByText("Couldn't load your bookings. Check your connection.")).toHaveCount(0)
})
