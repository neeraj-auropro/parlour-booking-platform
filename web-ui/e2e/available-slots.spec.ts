// BKG-002 end to end on the emulators (seeded menu; seeded step 15 min, notice 2 h). Each test sets the hours it
// needs for every day, and the seeded hours, break and rules are put back afterwards.
import { expect, test, type Page } from '@playwright/test'
import { timeLabel } from '../src/booking/availability'
import { shortDate } from '../src/booking/blocks'
import { parlourDate } from '../src/booking/slots'
import { ADMIN, DOCS } from './support'

const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']
const ahead = (days: number) => parlourDate(new Date(Date.now() + days * 86_400_000))
const DAY = ahead(3)

async function patch(path: string, fields: Record<string, unknown>) {
  const mask = Object.keys(fields)
    .map((f) => `updateMask.fieldPaths=${f}`)
    .join('&')
  const res = await fetch(`${DOCS}/${path}?${mask}`, {
    method: 'PATCH',
    headers: ADMIN,
    body: JSON.stringify({ fields }),
  })
  expect(res.ok).toBe(true)
}
const hhmm = (open: string, close: string) => ({
  mapValue: { fields: { open: { stringValue: open }, close: { stringValue: close } } },
})
const everyDay = (open: string, close: string) =>
  patch('settings/parlour', {
    hours: { mapValue: { fields: Object.fromEntries(DAYS.map((d) => [d, hhmm(open, close)])) } },
    breaks: { arrayValue: {} },
  })
// Holds by booking (C-040): `n` bookings each holding one 15-minute step from that time.
const hold = (date: string, held: Record<string, number>) =>
  patch(`slots/${date}`, {
    holds: {
      mapValue: {
        fields: Object.fromEntries(
          Object.entries(held).flatMap(([t, n]) =>
            Array.from({ length: n }, (_, i) => [
              `test-${t.replace(':', '')}-${String(i)}`,
              { mapValue: { fields: { start: { stringValue: t }, minutes: { integerValue: '15' } } } },
            ]),
          ),
        ),
      },
    },
  })

async function pickTimeFor(page: Page, service: RegExp, date: string) {
  await page.goto('/menu')
  await page.getByRole('button', { name: service }).click()
  await page.getByRole('link', { name: 'Pick a time' }).click()
  await page
    .getByRole('group', { name: 'Day' })
    .getByRole('button', { name: shortDate(date).split(' ').slice(0, 2).join(' ') })
    .click()
  return page.getByRole('group', { name: 'Free times' })
}

let saved: Record<string, unknown> = {}
test.beforeAll(async () => {
  const doc = (await (await fetch(`${DOCS}/settings/parlour`)).json()) as { fields: Record<string, unknown> }
  saved = { hours: doc.fields.hours, breaks: doc.fields.breaks, rules: doc.fields.rules }
})
test.afterEach(async () => {
  await patch('settings/parlour', saved)
  for (const date of [DAY, ahead(0)])
    await fetch(`${DOCS}/slots/${date}`, { method: 'DELETE', headers: ADMIN })
})

test('AC-1: only start times where the whole duration fits are shown, and full times appear greyed out', async ({
  page,
}) => {
  test.slow()
  await everyDay('10:00', '12:00')
  await hold(DAY, { '10:30': 1 })
  const free = await pickTimeFor(page, /^Fruit facial/, DAY) // 60 minutes, every 15
  // 10:00–11:00 are the starts that fit by 12:00; a hold at 10:30 fills 10:00, 10:15 and 10:30.
  await expect(free.getByRole('button')).toHaveCount(5)
  for (const t of ['10:00', '10:15', '10:30'])
    await expect(free.getByRole('button', { name: `${timeLabel(t)} full` })).toBeDisabled()
  for (const t of ['10:45', '11:00'])
    await expect(free.getByRole('button', { name: timeLabel(t) })).toBeEnabled()
})

test('AC-2: a slot that becomes full greys out without a refresh', async ({ page }) => {
  test.slow()
  await everyDay('10:00', '12:00')
  const free = await pickTimeFor(page, /^Fruit facial/, DAY)
  await free.getByRole('button', { name: '11:00 AM' }).click()
  await expect(page.getByRole('region', { name: 'Your time' })).toContainText('11:00 AM')
  // Another customer's booking now holds 11:30.
  await hold(DAY, { '11:30': 1 })
  await expect(free.getByRole('button', { name: '11:00 AM full' })).toBeDisabled()
  await expect(page.getByRole('status')).toHaveText('11:00 AM was just taken. Please pick another time.')
  await expect(page.getByRole('region', { name: 'Your time' })).toContainText('No time chosen')
})

test('V-1: a slot that fits only until closing time minus 10 minutes is not offered for a 15-minute service', async ({
  page,
}) => {
  test.slow()
  await everyDay('10:00', '11:55')
  const free = await pickTimeFor(page, /^Eyebrow threading/, DAY) // 15 minutes
  await expect(free.getByRole('button', { name: '11:30 AM' })).toBeEnabled() // ends 11:45
  await expect(free.getByRole('button', { name: '11:45 AM' })).toHaveCount(0) // would end 12:00, after 11:55
})

test('V-2: past times today are never shown', async ({ page }) => {
  test.slow()
  await everyDay('00:00', '23:45')
  await patch('settings/parlour', {
    rules: {
      mapValue: {
        fields: {
          windowDays: { integerValue: '14' },
          minNoticeHours: { integerValue: '0' },
          slotStepMinutes: { integerValue: '15' },
          requestExpiryHours: { integerValue: '4' },
          cancelCutoffHours: { integerValue: '3' },
        },
      },
    },
  })
  // The phone's clock reads 14:07 India time on DAY, so the test means the same whenever it runs.
  await page.clock.setFixedTime(new Date(`${DAY}T08:37:00Z`))
  const free = await pickTimeFor(page, /^Eyebrow threading/, DAY)
  await expect(free.getByRole('button').first()).toHaveText('2:15 PM')
  await expect(free.getByRole('button', { name: '2:00 PM' })).toHaveCount(0)
  await expect(free.getByRole('button', { name: '1:45 PM' })).toHaveCount(0)
})
