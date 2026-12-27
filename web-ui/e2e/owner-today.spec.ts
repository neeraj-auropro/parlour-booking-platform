// ADM-001 end to end on the emulators (seeded owner), at phone sizes and a tablet width (C-013).
import { expect, test, type Page } from '@playwright/test'
import { parlourDate } from '../src/booking/slots'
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

async function ownerToday(page: Page) {
  await page.goto('/owner')
  await page.getByLabel('Email').fill(OWNER.email)
  await page.getByLabel('Password').fill(OWNER.password)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('heading', { name: /^Today · /, level: 1 })).toBeVisible()
}

test.afterEach(async () => {
  for (const path of made.splice(0)) await fetch(`${DOCS}/${path}`, { method: 'DELETE', headers: ADMIN })
})

test("AC-1: pending requests show at the top with Confirm and Decline, followed by today's confirmed appointments in time order", async ({
  page,
}, info) => {
  test.slow() // seeds 16 documents over REST, then signs in; WebKit is slow when three suites share the machine
  const tag = info.project.name
  const today = parlourDate(new Date())
  for (const [id, name] of [
    ['req', 'Sneha'],
    ['late', 'Lakshmi'],
    ['early', 'Priya'],
    ['off', 'Ritu'],
    ['gone', 'Kavya'],
    ['late2', 'Divya'],
    ['sug', 'Asha'],
    ['ask', 'Nisha'],
  ] as const)
    await seed(`customers/e2e-today-${id}-${tag}`, {
      name: { stringValue: name },
      phone: { stringValue: '9876543210' },
    })
  // A request for a later day still waits for her answer; two confirmed today, seeded out of order (the later one
  // has the smaller id, so Firestore's id order is not time order); one declined.
  await seed(
    `bookings/today-req-${tag}`,
    booking(`e2e-today-req-${tag}`, 'requested', testDay(), '16:00', 900),
  )
  await seed(
    `bookings/today-1-late-${tag}`,
    booking(`e2e-today-late-${tag}`, 'confirmed', today, '19:00', 600),
  )
  await seed(
    `bookings/today-2-early-${tag}`,
    booking(`e2e-today-early-${tag}`, 'confirmed', today, '10:30', 900),
  )
  await seed(`bookings/today-off-${tag}`, booking(`e2e-today-off-${tag}`, 'declined', today, '12:00', 500))
  // None of these belong on the day's list: cancelled, expired, a suggestion, and a request for today (it shows
  // only in the requests section).
  for (const [id, status, start] of [
    ['gone', 'cancelled', '13:00'],
    ['late2', 'expired', '14:00'],
    ['sug', 'suggested', '15:00'],
    ['ask', 'requested', '17:00'],
  ] as const)
    await seed(`bookings/today-${id}-${tag}`, booking(`e2e-today-${id}-${tag}`, status, today, start, 500))

  await ownerToday(page)
  const waiting = page.getByRole('region', { name: 'Waiting for your answer' })
  const card = waiting.getByRole('article').filter({ hasText: 'Sneha' })
  await expect(card.getByRole('button', { name: /^Confirm Sneha/ })).toBeVisible()
  await expect(card.getByRole('button', { name: /^Decline Sneha/ })).toBeVisible()

  const list = page.getByRole('list', { name: "Today's appointments" })
  const rows = list.getByRole('link')
  await expect(rows.filter({ hasText: /Priya|Lakshmi|Ritu|Kavya|Divya|Asha|Nisha/ })).toHaveCount(2)
  const names = await rows.allTextContents()
  expect(names.findIndex((t) => t.includes('Priya'))).toBeLessThan(
    names.findIndex((t) => t.includes('Lakshmi')),
  )
  for (const absent of ['Ritu', 'Kavya', 'Divya', 'Asha', 'Nisha'])
    expect(names.some((t) => t.includes(absent))).toBe(false)
  // The requests come before the appointments on the page.
  const [w, l] = await Promise.all([waiting.boundingBox(), list.boundingBox()])
  expect((w?.y ?? 0) < (l?.y ?? 0)).toBe(true)
  await page.screenshot({ path: `test-results/evidence/ADM-001-today-${tag}.png`, fullPage: true })

  // C-013: the same screen works at a tablet width.
  await page.setViewportSize({ width: 820, height: 1180 })
  await expect(card.getByRole('button', { name: /^Confirm Sneha/ })).toBeVisible()
  await expect(list).toBeVisible()
})
