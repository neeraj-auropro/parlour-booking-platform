// ADM-004 end to end on the emulators (seeded owner), at phone sizes: the owner opens a customer from her list and
// sees every visit and no-show and her private note (C-088); the customer can never read that note (V-1).
import { expect, test } from '@playwright/test'
import { ADMIN, AUTH, DOCS, PROJECT } from './support'

const OWNER = { email: process.env.SEED_OWNER_EMAIL ?? '', password: process.env.SEED_OWNER_PASSWORD ?? '' }
const made: string[] = []

async function put(path: string, fields: object) {
  made.push(path)
  const res = await fetch(`${DOCS}/${path}`, {
    method: 'PATCH',
    headers: ADMIN,
    body: JSON.stringify({ fields }),
  })
  expect(res.ok).toBe(true)
}
const s = (v: string) => ({ stringValue: v })
const items = (...names: string[]) => ({
  arrayValue: {
    values: names.map((name) => ({
      mapValue: {
        fields: {
          kind: s('service'),
          id: s(name.toLowerCase().replace(/\W+/g, '-')),
          name: s(name),
          price: { integerValue: '300' },
          minutes: { integerValue: '30' },
        },
      },
    })),
  },
})

test.afterEach(async () => {
  for (const path of made.splice(0)) await fetch(`${DOCS}/${path}`, { method: 'DELETE', headers: ADMIN })
})

test('AC-1: the owner opens a customer from the list and sees every visit, no-show and her private note', async ({
  page,
}, info) => {
  const tag = `${info.project.name}${String(Date.now()).slice(-6)}`
  const uid = `adm4-${tag}`
  const name = `Lakshmi ${tag}`
  await put(`customers/${uid}`, { name: s(name), phone: s('9123456780') })
  made.push(`customerNotes/${uid}`) // saved by the screen below
  const past = (id: string, date: string, status: string, ...names: string[]) =>
    put(`bookings/${id}-${tag}`, {
      customerId: s(uid),
      status: s(status),
      date: s(date),
      start: s('10:00'),
      items: items(...names),
    })
  await past('adm4-1', '2026-11-15', 'done', 'Threading', 'Fruit facial')
  await past('adm4-2', '2026-10-18', 'done', 'Threading')
  await past('adm4-3', '2026-09-20', 'no-show', 'Waxing')
  // Not visits: no owner queue lists a cancelled booking, so other specs never see it.
  await past('adm4-4', '2026-12-02', 'cancelled', 'Pedicure')

  // The seeded visits are in 2026 and the lines leave out this year, so the phone's clock is fixed in Dec 2026:
  // from 1 Jan 2027 they would read "15 Nov 2026".
  await page.clock.setFixedTime(new Date('2026-12-20T12:00:00+05:30'))
  const problems: string[] = []
  // WebKit on Windows (local runs only) drops a request now and then and retries it: the browser logs "Send failed
  // since rewinding…" and Firestore logs that its stream "transport errored". Only there are these two not counted;
  // on CI (Linux) every error and warning counts.
  const windowsWebKit = process.platform === 'win32' && info.project.name === 'iphone'
  const transportRetry = /Send failed since rewinding of the data stream failed|transport errored/
  page.on('console', (m) => {
    if (m.type() !== 'error' && m.type() !== 'warning') return
    if (windowsWebKit && transportRetry.test(m.text())) return
    problems.push(m.text())
  })
  await page.goto('/owner')
  await page.getByLabel('Email').fill(OWNER.email)
  await page.getByLabel('Password').fill(OWNER.password)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.getByRole('link', { name: 'Customers' }).click()
  await page.getByRole('searchbox', { name: 'Search' }).fill(tag)
  await page.getByRole('link', { name: new RegExp(`^${name}`) }).click()

  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible()
  await expect(page.getByText('91234 56780 · 2 visits · 1 no-show')).toBeVisible()
  await expect(page.getByRole('list', { name: 'History' }).getByRole('listitem')).toHaveText([
    '15 Nov · Threading, Fruit facial · Done',
    '18 Oct · Threading · Done',
    '20 Sep · Waxing · No-show',
  ])
  const note = page.getByRole('textbox', { name: 'Private note' })
  await expect(note).toHaveValue('')
  await note.fill('Sensitive skin — use honey wax.')
  await page.getByRole('button', { name: 'Save note' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Note saved.' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('textbox', { name: 'Private note' })).toHaveValue(
    'Sensitive skin — use honey wax.',
  )
  // Phone width: nothing scrolls sideways.
  expect(await page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')).toBe(true)
  // No console errors or warnings through sign-in, list, record, save and reload.
  expect(problems).toEqual([])
})

test('V-1: the customer cannot read her owner note, or write one', async () => {
  const tag = test.info().project.name
  // A real customer account on the Auth emulator, with her own record and an owner note about her.
  const res = await fetch(
    `http://${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-api-key`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: `adm4-${tag}-${String(Date.now())}@parlour.test`,
        password: 'customer-pass-123',
        returnSecureToken: true,
      }),
    },
  )
  expect(res.ok).toBe(true)
  const { localId: uid, idToken } = (await res.json()) as { localId: string; idToken: string }
  await put(`customers/${uid}`, { name: s('Priya'), phone: s('9876543210') })
  await put(`customerNotes/${uid}`, {
    text: s('Often late'),
    updatedAt: { timestampValue: new Date().toISOString() },
  })
  const as = (token?: string) => ({
    'content-type': 'application/json',
    ...(token ? { authorization: `Bearer ${token}` } : {}),
  })

  // Her own record is hers to read (ACC-003); the note about her is not.
  expect((await fetch(`${DOCS}/customers/${uid}`, { headers: as(idToken) })).status).toBe(200)
  expect((await fetch(`${DOCS}/customerNotes/${uid}`, { headers: as(idToken) })).status).toBe(403)
  expect((await fetch(`${DOCS}/customerNotes/${uid}`, { headers: as() })).status).toBe(403) // signed out
  const write = await fetch(`${DOCS}:commit`, {
    method: 'POST',
    headers: as(idToken),
    body: JSON.stringify({
      writes: [
        {
          update: {
            name: `projects/${PROJECT}/databases/(default)/documents/customerNotes/${uid}`,
            fields: { text: s('Always on time') },
          },
          updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
        },
      ],
    }),
  })
  expect(write.status).toBe(403)
  const stored = (await (await fetch(`${DOCS}/customerNotes/${uid}`, { headers: ADMIN })).json()) as {
    fields: { text: { stringValue: string } }
  }
  expect(stored.fields.text.stringValue).toBe('Often late')
})
