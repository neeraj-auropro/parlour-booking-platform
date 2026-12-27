// CX-007 end to end on the emulators (seeded owner), at phone sizes: she shows or hides reviews (C-070).
import { expect, test, type Page } from '@playwright/test'
import { ADMIN, AUTH, DOCS, ownerToken, PROJECT } from './support'

const OWNER = { email: process.env.SEED_OWNER_EMAIL ?? '', password: process.env.SEED_OWNER_PASSWORD ?? '' }
const SHOTS = '../execution/customer-experience/showcase/approve-reviews/screenshots'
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

/** Her Done visit and the review she sent for it; `shown` makes it an approved one. */
async function review(id: string, uid: string, comment: string, shown = false) {
  await put(`customers/${uid}`, { name: { stringValue: 'Meena' }, phone: { stringValue: '9876543210' } })
  await put(`bookings/${id}`, {
    customerId: { stringValue: uid },
    status: { stringValue: 'done' },
    date: { stringValue: '2026-12-19' },
  })
  await put(`reviews/${id}`, {
    bookingId: { stringValue: id },
    customerId: { stringValue: uid },
    rating: { integerValue: '4' },
    comment: { stringValue: comment },
    approved: { booleanValue: shown },
    createdAt: { timestampValue: new Date().toISOString() },
    ...(shown ? { decidedAt: { timestampValue: new Date().toISOString() } } : {}),
  })
}

/** The approved reviews anyone can read, as a signed-out visitor asks for them. */
async function publicComments(): Promise<string[]> {
  const res = await fetch(`${DOCS}:runQuery`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: 'reviews' }],
        where: {
          fieldFilter: { field: { fieldPath: 'approved' }, op: 'EQUAL', value: { booleanValue: true } },
        },
      },
    }),
  })
  expect(res.ok).toBe(true)
  const rows = (await res.json()) as { document?: { fields: { comment: { stringValue: string } } } }[]
  return rows.flatMap((r) => (r.document ? [r.document.fields.comment.stringValue] : []))
}

async function signInAt(page: Page, path: string) {
  await page.goto(path)
  await page.getByLabel('Email').fill(OWNER.email)
  await page.getByLabel('Password').fill(OWNER.password)
  await page.getByRole('button', { name: 'Sign in' }).click()
}

const card = (page: Page, comment: string) =>
  page.getByRole('listitem').filter({ has: page.getByText(comment, { exact: true }) })

test.afterEach(async () => {
  for (const path of made.splice(0)) await fetch(`${DOCS}/${path}`, { method: 'DELETE', headers: ADMIN })
})

test('AC-1: the owner shows a waiting review on the site and customers can read it', async ({
  page,
}, info) => {
  const tag = info.project.name
  const comment = `Lovely threading (${tag} ${String(Date.now())})`
  await review(`rva-${tag}`, `rva-cust-${tag}`, comment)
  expect(await publicComments()).not.toContain(comment)

  await signInAt(page, '/owner/settings')
  await page.getByRole('link', { name: /^Reviews/ }).click()
  await expect(page.getByRole('heading', { name: 'Reviews', level: 1 })).toBeVisible()
  const waiting = page.getByRole('region', { name: /^Waiting/ })
  await expect(card(page, comment)).toBeVisible()
  await expect(waiting.getByText(comment)).toBeVisible()
  await expect(card(page, comment).getByText('— Meena', { exact: false })).toBeVisible()
  await page.screenshot({ path: `${SHOTS}/CX-007-waiting-${tag}.png`, fullPage: true })

  await card(page, comment).getByRole('button', { name: 'Show on site' }).click()
  await expect(page.getByRole('status')).toHaveText('Shown on your page.')
  await expect(page.getByRole('region', { name: /^On your page/ }).getByText(comment)).toBeVisible()
  await expect.poll(publicComments).toContain(comment)
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.screenshot({ path: `${SHOTS}/CX-007-shown-dark-${tag}.png`, fullPage: true })
})

test('AC-2: the owner hides a shown review; it leaves the public list but stays on her screen', async ({
  page,
}, info) => {
  const tag = info.project.name
  const comment = `Quick and neat (${tag} ${String(Date.now())})`
  await review(`rvh-${tag}`, `rvh-cust-${tag}`, comment, true)
  expect(await publicComments()).toContain(comment)

  await signInAt(page, '/owner/reviews')
  await card(page, comment).getByRole('button', { name: 'Hide' }).click()
  await expect(page.getByRole('status')).toHaveText('Hidden.')
  await expect.poll(publicComments).not.toContain(comment)
  // Leave and come back (a fresh screen and listener). Not page.reload(): on Windows WebKit a reload often fails
  // to re-check the owner's account (the known owner-sign-in transport flake; CI passes).
  await page.getByRole('link', { name: 'Settings' }).click()
  await page.getByRole('link', { name: /^Reviews/ }).click()
  await expect(page.getByRole('region', { name: /^Hidden/ }).getByText(comment)).toBeVisible()
  await expect(card(page, comment).getByRole('button', { name: 'Show on site' })).toBeVisible()
  await page.screenshot({ path: `${SHOTS}/CX-007-hidden-${tag}.png`, fullPage: true })
})

test('V-1: a customer cannot approve a review, even her own', async () => {
  const tag = test.info().project.name
  const comment = `My own review (${tag} ${String(Date.now())})`
  // A real customer account (email and password on the Auth emulator), owner of the visit and the review.
  const res = await fetch(
    `http://${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-api-key`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: `rvv-${tag}-${String(Date.now())}@parlour.test`,
        password: 'customer-pass-123',
        returnSecureToken: true,
      }),
    },
  )
  const { localId: uid, idToken } = (await res.json()) as { localId: string; idToken: string }
  const id = `rvv-${tag}`
  await review(id, uid, comment)

  // The write the owner's screen makes: approved, with the server's time as decidedAt.
  const approve = (token?: string) =>
    fetch(`${DOCS}:commit`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({
        writes: [
          {
            update: {
              name: `projects/${PROJECT}/databases/(default)/documents/reviews/${id}`,
              fields: { approved: { booleanValue: true } },
            },
            updateMask: { fieldPaths: ['approved'] },
            updateTransforms: [{ fieldPath: 'decidedAt', setToServerValue: 'REQUEST_TIME' }],
          },
        ],
      }),
    })
  const approvedNow = async () =>
    (
      (await (await fetch(`${DOCS}/reviews/${id}`, { headers: ADMIN })).json()) as {
        fields: { approved: { booleanValue: boolean } }
      }
    ).fields.approved.booleanValue
  expect((await approve(idToken)).status).toBe(403)
  expect((await approve()).status).toBe(403) // signed out
  expect(await approvedNow()).toBe(false)
  expect(await publicComments()).not.toContain(comment)
  // The same write as the owner goes through: it is who asks that is refused, not the write.
  expect((await approve(await ownerToken())).status).toBe(200)
  expect(await approvedNow()).toBe(true)
})
