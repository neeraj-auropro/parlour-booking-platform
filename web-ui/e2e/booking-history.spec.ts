// CX-010 end to end on the emulators (seeded menu and hours), at phone sizes.
import { expect, test } from '@playwright/test'
import { timeLabel } from '../src/booking/availability'
import { shortDate } from '../src/booking/blocks'
import { ADMIN, DOCS, storedUser, testDay } from './support'

const DAY = testDay()
const made: string[] = []

/** A date `n` days from today in India (negative: in the past). */
const daysFromNow = (n: number) =>
  new Date(Date.now() + n * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })

test.afterEach(async () => {
  for (const path of made.splice(0)) await fetch(`${DOCS}/${path}`, { method: 'DELETE', headers: ADMIN })
  await fetch(`${DOCS}/slots/${DAY}`, { method: 'DELETE', headers: ADMIN })
})

/** A booking written as the server holds it (the owner's app, earlier visits). */
async function seed(
  id: string,
  customerId: string,
  date: string,
  start: string,
  status: string,
  service: string,
) {
  made.push(`bookings/${id}`)
  const res = await fetch(`${DOCS}/bookings/${id}`, {
    method: 'PATCH',
    headers: ADMIN,
    body: JSON.stringify({
      fields: {
        customerId: { stringValue: customerId },
        status: { stringValue: status },
        date: { stringValue: date },
        start: { stringValue: start },
        minutes: { integerValue: '30' },
        items: {
          arrayValue: {
            values: [
              {
                mapValue: {
                  fields: {
                    kind: { stringValue: 'service' },
                    id: { stringValue: 's1' },
                    name: { stringValue: service },
                    minutes: { integerValue: '30' },
                    price: { integerValue: '300' },
                  },
                },
              },
            ],
          },
        },
        totalPrice: { integerValue: '300' },
        note: { stringValue: '' },
        expiryHours: { integerValue: '4' },
        createdAt: { timestampValue: new Date().toISOString() },
      },
    }),
  })
  expect(res.ok).toBe(true)
}

test('AC-1: My bookings lists her upcoming bookings first, then past ones', async ({ page }, info) => {
  test.slow()
  // She requests a booking as a guest: her session on this phone.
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
  await expect(page.getByRole('heading', { name: 'Waiting for the parlour to confirm' })).toBeVisible()
  const requested = new URL(page.url()).pathname.split('/').pop() ?? ''
  made.push(`bookings/${requested}`)
  const me = (await storedUser(page))?.uid ?? ''
  expect(me).not.toBe('')

  // Her earlier and later bookings, and someone else's.
  const tag = info.project.name
  const later = daysFromNow(20)
  const lastMonth = daysFromNow(-30)
  const lastWeek = daysFromNow(-7)
  await seed(`h-later-${tag}`, me, later, '11:00', 'confirmed', 'Hair spa')
  await seed(`h-done-${tag}`, me, lastMonth, '12:00', 'done', 'Eyebrow threading')
  await seed(`h-cancelled-${tag}`, me, lastWeek, '10:00', 'cancelled', 'Waxing')
  await seed(`h-other-${tag}`, `someone-else-${tag}`, later, '12:00', 'confirmed', 'Bridal makeup')

  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Bookings' }).click()
  await expect(page.getByRole('heading', { name: 'My bookings', level: 1 })).toBeVisible()
  const upcoming = page.getByRole('region', { name: 'Upcoming' }).getByRole('link')
  // The booking rows (CX-011 adds a Book again link beside each past one).
  const past = page
    .getByRole('region', { name: 'Past' })
    .getByRole('link')
    .filter({ hasNotText: 'Book again' })
  await expect(upcoming).toHaveText([
    `${shortDate(DAY)} · ${timeLabel('15:00')}Fruit facialRequested`,
    `${shortDate(later)} · ${timeLabel('11:00')}Hair spaConfirmed`,
  ])
  await expect(past).toHaveText([
    `${shortDate(lastWeek)} · ${timeLabel('10:00')}WaxingCancelled`,
    `${shortDate(lastMonth)} · ${timeLabel('12:00')}Eyebrow threadingDone`,
  ])
  // Upcoming comes before Past on the page, and nobody else's booking is shown.
  await expect(page.getByRole('region')).toHaveText([/^Upcoming/, /^Past/])
  await expect(page.getByText('Bridal makeup')).toHaveCount(0)
  await page.screenshot({ path: `test-results/evidence/CX-010-list-${tag}.png`, fullPage: true })
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.screenshot({ path: `test-results/evidence/CX-010-list-dark-${tag}.png`, fullPage: true })
  await page.emulateMedia({ colorScheme: 'light' })

  // A row opens her status page.
  await upcoming.first().click()
  await expect(page).toHaveURL(new RegExp(`/booking/${requested}$`))
  await expect(page.getByRole('heading', { name: 'Waiting for the parlour to confirm' })).toBeVisible()
})
