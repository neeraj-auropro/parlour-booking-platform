// CX-003 end to end on the emulators: the home page's open-now badge follows the real hours, breaks and blocks.
// The page's clock is fixed at 12:00 noon (parlour time) on `today`, and today's hours are set to 00:00-23:59 with
// no break, so the result never depends on when the test runs (not even near midnight).
import { expect, test } from '@playwright/test'
import { ADMIN, DOCS } from './support'

const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
const weekday = (['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const)[
  new Date(`${today}T00:00:00Z`).getUTCDay()
]
const str = (v: string | null) => (v === null ? { nullValue: null } : { stringValue: v })
const range = (r: { open?: string; close?: string; start?: string; end?: string }) => ({
  mapValue: { fields: Object.fromEntries(Object.entries(r).map(([k, v]) => [k, { stringValue: v }])) },
})

async function patch(path: string, mask: string[], fields: object) {
  const q = mask.map((f) => `updateMask.fieldPaths=${f}`).join('&')
  const res = await fetch(`${DOCS}/${path}?${q}`, {
    method: 'PATCH',
    headers: ADMIN,
    body: JSON.stringify({ fields }),
  })
  expect(res.ok, await res.text()).toBe(true)
}

type Rest = Record<string, unknown>

/** Today's hours and the breaks exactly as stored (REST values), to put back afterwards. */
async function savedToday(): Promise<{ day: unknown; breaks: unknown }> {
  const res = await fetch(`${DOCS}/settings/parlour`, { headers: ADMIN })
  const f = ((await res.json()) as { fields: Rest }).fields
  const hours = (f.hours as { mapValue: { fields: Rest } }).mapValue.fields
  return { day: hours[weekday] ?? { nullValue: null }, breaks: f.breaks ?? { arrayValue: {} } }
}

async function setToday(day: unknown, breaks: unknown) {
  await patch('settings/parlour', [`hours.${weekday}`, 'breaks'], {
    hours: { mapValue: { fields: { [weekday]: day } } },
    breaks,
  })
}

async function block(id: string, start: string | null, end: string | null) {
  await patch(`blocks/${id}`, ['from', 'to', 'start', 'end', 'reason'], {
    from: str(today),
    to: str(today),
    start: str(start),
    end: str(end),
    reason: str('Test'),
  })
}

const badge = (page: import('@playwright/test').Page) =>
  page.getByText(/^● ?(Open now|Opens at|Closed today)/)

test('AC-1: the home page reads Open now, Opens at or Closed today from the hours, breaks and blocks', async ({
  page,
}) => {
  const saved = await savedToday()
  try {
    await setToday(range({ open: '00:00', close: '23:59' }), { arrayValue: {} })
    await page.clock.setFixedTime(new Date(`${today}T12:00:00+05:30`))
    await page.goto('/')
    await expect(badge(page)).toHaveText('● Open now · closes 11:59 PM')

    // A blocked time covering now: closed until it ends, then open again.
    await block('cx003-e2e-time', '00:00', '23:58')
    await page.reload()
    await expect(badge(page)).toHaveText('● Opens at 11:58 PM')

    // A whole-day block: closed today.
    await block('cx003-e2e-day', null, null)
    await page.reload()
    await expect(badge(page)).toHaveText('● Closed today')
  } finally {
    for (const id of ['cx003-e2e-time', 'cx003-e2e-day'])
      await fetch(`${DOCS}/blocks/${id}`, { method: 'DELETE', headers: ADMIN })
    await setToday(saved.day, saved.breaks)
  }
})
