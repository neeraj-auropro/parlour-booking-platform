// BKG-005 end to end on the emulators: two customers request the same time at the same moment.
import { expect, test, type Page } from '@playwright/test'
import { timeLabel } from '../src/booking/availability'
import { shortDate } from '../src/booking/blocks'
import { parlourDate } from '../src/booking/slots'
import { ADMIN, DOCS } from './support'

// 3 or 4 days ahead, never a Tuesday (the seeded weekly day off).
const DAY =
  [3, 4]
    .map((n) => parlourDate(new Date(Date.now() + n * 86_400_000)))
    .find((d) => new Date(`${d}T00:00:00Z`).getUTCDay() !== 2) ?? ''
const TIME = '16:00'

async function reviewAt(page: Page, name: string) {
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
  await page.getByLabel('Name').fill(name)
  await page.getByLabel('Phone (WhatsApp)').fill('98765 43210')
  await page.getByRole('button', { name: 'Review booking' }).click()
  return page.getByRole('button', { name: 'Request booking' })
}

async function bookingsAt(start: string) {
  const res = await fetch(`${DOCS}:runQuery`, {
    method: 'POST',
    headers: ADMIN,
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: 'bookings' }],
        where: { fieldFilter: { field: { fieldPath: 'date' }, op: 'EQUAL', value: { stringValue: DAY } } },
      },
    }),
  })
  const rows = (await res.json()) as {
    document?: { name: string; fields: { start: { stringValue: string } } }
  }[]
  return rows.flatMap((r) =>
    r.document && r.document.fields.start.stringValue === start ? [r.document] : [],
  )
}

test.afterEach(async () => {
  for (const d of await bookingsAt(TIME))
    await fetch(`${DOCS}/${d.name.split('/documents/')[1]}`, { method: 'DELETE', headers: ADMIN })
  await fetch(`${DOCS}/slots/${DAY}`, { method: 'DELETE', headers: ADMIN })
})

test('AC-1: two customers requesting 16:00 at the same moment: exactly one succeeds, the other is told it was just taken and shown the nearest free times', async ({
  page,
  browser,
}) => {
  test.slow()
  const otherContext = await browser.newContext({ ...test.info().project.use })
  try {
    const other = await otherContext.newPage()
    const [mine, theirs] = await Promise.all([reviewAt(page, 'Sneha'), reviewAt(other, 'Priya')])
    // Both tap together. If one screen's live update removes the button first, that tap finds nothing to press;
    // the truly simultaneous case is proved against the emulator (tests/rules/double-booking.test.ts, V-1).
    const tap = (b: typeof mine) => b.click({ timeout: 5_000 }).catch(() => undefined)
    await Promise.all([tap(mine), tap(theirs)])

    const waiting = (p: Page) => p.getByRole('heading', { name: 'Waiting for the parlour to confirm' })
    const told = (p: Page) => p.getByText(/was just taken|is no longer available/)
    await expect(waiting(page).or(told(page))).toBeVisible()
    await expect(waiting(other).or(told(other))).toBeVisible()
    const winners = (await waiting(page).count()) + (await waiting(other).count())
    expect(winners).toBe(1)
    const loser = (await waiting(page).count()) ? other : page
    await expect(
      loser.getByRole('group', { name: 'Nearest free times' }).getByRole('button'),
    ).not.toHaveCount(0)
    await loser.screenshot({
      path: `test-results/evidence/BKG-005-taken-${test.info().project.name}.png`,
      fullPage: true,
    })
    expect(await bookingsAt(TIME)).toHaveLength(1)
  } finally {
    await otherContext.close()
  }
})
