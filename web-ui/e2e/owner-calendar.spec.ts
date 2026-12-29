// ADM-002 end to end on the emulators (seeded owner): the week calendar on both phones.
import { expect, test, type Page } from '@playwright/test'
import { parlourDate } from '../src/booking/slots'
import { shortDate } from '../src/booking/blocks'
import { weekOf } from '../src/owner/calendar/week'
import { ADMIN, DOCS, testDay } from './support'

const OWNER = { email: process.env.SEED_OWNER_EMAIL ?? '', password: process.env.SEED_OWNER_PASSWORD ?? '' }
const made: string[] = []

async function seed(path: string, fields: Record<string, unknown>) {
  made.push(path)
  await fetch(`${DOCS}/${path}`, { method: 'PATCH', headers: ADMIN, body: JSON.stringify({ fields }) })
}

const booking = (customerId: string, status: string, date: string, start: string, price: number) => ({
  customerId: { stringValue: customerId },
  status: { stringValue: status },
  date: { stringValue: date },
  start: { stringValue: start },
  minutes: { integerValue: '60' },
  items: {
    arrayValue: {
      values: [
        {
          mapValue: {
            fields: {
              kind: { stringValue: 'service' },
              id: { stringValue: 's5' },
              name: { stringValue: 'Fruit facial' },
              minutes: { integerValue: '60' },
              price: { integerValue: String(price) },
            },
          },
        },
      ],
    },
  },
  totalPrice: { integerValue: String(price) },
  note: { stringValue: '' },
  expiryHours: { integerValue: '4' },
  createdAt: { timestampValue: new Date().toISOString() },
})

test.afterEach(async () => {
  for (const path of made.splice(0)) await fetch(`${DOCS}/${path}`, { method: 'DELETE', headers: ADMIN })
})

async function ownerCalendar(page: Page) {
  await page.goto('/owner')
  await page.getByLabel('Email').fill(OWNER.email)
  await page.getByLabel('Password').fill(OWNER.password)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('heading', { name: /^Today · /, level: 1 })).toBeVisible()
  await page.getByRole('navigation', { name: 'Owner' }).getByRole('link', { name: 'Calendar' }).click()
  await expect(page.getByRole('heading', { name: /^Calendar · /, level: 1 })).toBeVisible()
}

test('AC-1: each day shows its bookings and blocked times, and tapping one opens it', async ({
  page,
}, info) => {
  test.slow() // seeds over REST, then signs in; WebKit is slow when suites share the machine
  const tag = info.project.name
  const day = testDay()
  await seed(`customers/e2e-cal-${tag}`, {
    name: { stringValue: 'Meena' },
    phone: { stringValue: '9876543210' },
  })
  await seed(`bookings/cal-${tag}`, booking(`e2e-cal-${tag}`, 'confirmed', day, '18:00', 900))
  await seed(`bookings/cal-off-${tag}`, booking(`e2e-cal-${tag}`, 'declined', day, '11:00', 500))
  await seed(`blocks/cal-${tag}`, {
    from: { stringValue: day },
    to: { stringValue: day },
    start: { stringValue: '14:00' },
    end: { stringValue: '15:00' },
    reason: { stringValue: 'Personal work' },
  })

  await ownerCalendar(page)
  // Move to the week that holds the seeded day.
  const weeks = Math.round(
    (Date.parse(weekOf(day)[0] ?? day) - Date.parse(weekOf(parlourDate(new Date()))[0] ?? day)) /
      (7 * 86_400_000),
  )
  for (let i = 0; i < weeks; i++) await page.getByRole('button', { name: 'Next week' }).click()
  await expect(page.getByRole('region')).toHaveCount(7)
  const card = page.getByRole('region', { name: new RegExp(`^${shortDate(day)}`) })
  await expect(card.getByRole('link', { name: /Blocked 2:00 PM – 3:00 PM · Personal work/ })).toBeVisible()
  const row = card.getByRole('link', { name: /6:00 PM.*Meena.*Confirmed/ })
  await expect(row).toHaveCount(1)
  await expect(card.getByRole('link').filter({ hasText: 'Meena' })).toHaveCount(1) // the declined one is left out
  await page.screenshot({ path: `test-results/evidence/ADM-002-calendar-${tag}.png`, fullPage: true })
  await row.click()
  await expect(page).toHaveURL(new RegExp(`/owner/booking/cal-${tag}$`))
})
