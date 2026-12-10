// SET-010 end to end on the emulators (seeded owner; seeded rules 14 days, 2 hours, 15 minutes), phone sizes.
import { expect, test, type Page } from '@playwright/test'
import { parlourDate, withinBookingWindow } from '../src/booking/slots'
import { ADMIN, DOCS } from './support'

const OWNER = { email: process.env.SEED_OWNER_EMAIL ?? '', password: process.env.SEED_OWNER_PASSWORD ?? '' }

/** The window a customer (no sign-in) reads. */
async function publicWindow() {
  const doc = (await (await fetch(`${DOCS}/settings/parlour`)).json()) as {
    fields: { rules: { mapValue: { fields: Record<string, { integerValue: string }> } } }
  }
  const f = doc.fields.rules.mapValue.fields
  return {
    windowDays: Number(f.windowDays.integerValue),
    minNoticeHours: Number(f.minNoticeHours.integerValue),
  }
}

async function change(page: Page, title: string, label: string, value: string) {
  await page.getByRole('button', { name: `Change ${title}` }).click()
  await page.getByLabel(label).fill(value)
  await page.getByRole('button', { name: `Save ${title}` }).click()
}

const plusDays = (date: string, n: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)

test('AC-1: a window of 30 days and notice of 2 hours → nothing earlier than 2 hours from now or later than 30 days ahead is offered', async ({
  page,
}) => {
  test.slow()
  await page.goto('/owner/settings/rules')
  await page.getByLabel('Email').fill(OWNER.email)
  await page.getByLabel('Password').fill(OWNER.password)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('heading', { name: 'Booking rules', level: 1 })).toBeVisible()

  await change(page, 'book up to', 'Days ahead', '30')
  await expect(page.getByText('30 days ahead', { exact: true })).toBeVisible()
  await change(page, 'minimum notice', 'Hours of notice', '3')
  await expect.poll(publicWindow).toEqual({ windowDays: 30, minNoticeHours: 3 })
  await change(page, 'minimum notice', 'Hours of notice', '2')
  await expect.poll(publicWindow).toEqual({ windowDays: 30, minNoticeHours: 2 })

  // What a customer's slots would be, from the data they read (C-030: BKG-002 applies withinBookingWindow).
  const window = await publicWindow()
  const now = new Date()
  const today = parlourDate(now)
  const all = Array.from(
    { length: 48 },
    (_, i) => `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`,
  )
  const earliest = now.getTime() + 2 * 3_600_000
  const latest = now.getTime() + 30 * 86_400_000
  for (const date of [today, plusDays(today, 1), plusDays(today, 30), plusDays(today, 31)]) {
    for (const t of withinBookingWindow(date, all, now, window)) {
      const when = Date.parse(`${date}T${t}:00+05:30`)
      expect(when).toBeGreaterThanOrEqual(earliest)
      expect(when).toBeLessThanOrEqual(latest)
    }
  }
  expect(withinBookingWindow(plusDays(today, 31), all, now, window)).toEqual([])
  expect(withinBookingWindow(plusDays(today, 2), all, now, window)).toHaveLength(48)

  await change(page, 'book up to', 'Days ahead', '14')
  await expect.poll(publicWindow).toEqual({ windowDays: 14, minNoticeHours: 2 })
})

// Back to the seeded rules for the other phone size, even if the test failed half way.
test.afterEach(async () => {
  const res = await fetch(
    `${DOCS}/settings/parlour?updateMask.fieldPaths=rules.windowDays&updateMask.fieldPaths=rules.minNoticeHours`,
    {
      method: 'PATCH',
      headers: ADMIN,
      body: JSON.stringify({
        fields: {
          rules: {
            mapValue: {
              fields: { windowDays: { integerValue: '14' }, minNoticeHours: { integerValue: '2' } },
            },
          },
        },
      }),
    },
  )
  expect(res.ok).toBe(true)
})
