// ACC-002 end to end on the emulators, at phone sizes. Each test makes its own owner account so
// "sign out everywhere" never ends another test's session. Run: npm run test:e2e
import { expect, test, type Page } from '@playwright/test'

const AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST ?? '127.0.0.1:9099'
const STORE = process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080'
const PROJECT = process.env.VITE_FIREBASE_PROJECT_ID ?? 'demo-parlour'
const ADMIN = { 'content-type': 'application/json', authorization: 'Bearer owner' } // emulator-only

async function makeOwner(tag: string) {
  const email = `owner-${tag}-${String(Date.now())}@parlour.test`
  const password = crypto.randomUUID() // a fresh throwaway password per run (emulator only)
  const res = await fetch(`http://${AUTH}/identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts`, {
    method: 'POST',
    headers: ADMIN,
    body: JSON.stringify({ email, password }),
  })
  expect(res.ok).toBe(true)
  const { localId } = (await res.json()) as { localId: string }
  const role = await fetch(
    `http://${STORE}/v1/projects/${PROJECT}/databases/(default)/documents/users/${localId}`,
    { method: 'PATCH', headers: ADMIN, body: JSON.stringify({ fields: { role: { stringValue: 'owner' } } }) },
  )
  expect(role.ok).toBe(true)
  return { email, password, uid: localId }
}

/**
 * Waits until a new sign-in is clearly after her "sign out everywhere" cut-off. The rules compare `auth_time`, which is
 * in whole seconds, so a sign-in within the same second as the cut-off is (correctly) still refused. Reads the cut-off
 * from Firestore and waits for the next whole second, instead of racing it.
 */
async function waitPastCutOff(uid: string) {
  const res = await fetch(
    `http://${STORE}/v1/projects/${PROJECT}/databases/(default)/documents/users/${uid}`,
    {
      headers: ADMIN,
    },
  )
  expect(res.ok).toBe(true)
  const doc = (await res.json()) as { fields?: { sessionsValidAfter?: { timestampValue?: string } } }
  const cutOff = Date.parse(doc.fields?.sessionsValidAfter?.timestampValue ?? '')
  expect(Number.isNaN(cutOff)).toBe(false)
  const firstGoodSecond = (Math.floor(cutOff / 1000) + 1) * 1000
  await expect.poll(() => Date.now(), { intervals: [100] }).toBeGreaterThan(firstGoodSecond + 50)
}

async function signIn(page: Page, email: string, password: string) {
  await page.goto('/owner')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill(password)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('heading', { name: /^Today · /, level: 1 })).toBeVisible()
}

test('AC-1: signing out ends the session and Back does not reopen admin pages', async ({ page }, info) => {
  const owner = await makeOwner(`one-${info.project.name}`)
  await signIn(page, owner.email, owner.password)
  await page.getByRole('link', { name: 'Settings' }).click()
  await page.getByRole('button', { name: 'Sign out', exact: true }).click()
  // The page is replaced by a fresh /owner load; wait for it before pressing Back.
  await page.waitForURL((u) => u.pathname === '/owner', { waitUntil: 'load' })
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible()
  await page.goBack()
  await page.waitForLoadState('load')
  await expect(page.getByRole('navigation', { name: 'Owner' })).toHaveCount(0)
  await page.goto('/owner/requests')
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible()
})

test('AC-2: sign out everywhere ends every other session within one minute', async ({ browser }, info) => {
  const owner = await makeOwner(`all-${info.project.name}`)
  const phone = await browser.newPage()
  const laptop = await (await browser.newContext()).newPage()
  await signIn(phone, owner.email, owner.password)
  await signIn(laptop, owner.email, owner.password)
  await phone.getByRole('link', { name: 'Settings' }).click()
  await phone.getByRole('button', { name: 'Sign out everywhere' }).click()
  await phone.getByRole('button', { name: 'Yes, sign out everywhere' }).click()
  await expect(laptop.getByText('You were signed out on all devices.')).toBeVisible({ timeout: 60_000 })
  await expect(laptop.getByRole('heading', { name: 'Welcome back' })).toBeVisible()
  await expect(phone.getByRole('heading', { name: 'Welcome back' })).toBeVisible({ timeout: 60_000 })
  // Signing in again afterwards works (the new session is after the cut-off).
  await waitPastCutOff(owner.uid)
  await laptop.getByLabel('Email').fill(owner.email)
  await laptop.getByLabel('Password').fill(owner.password)
  await laptop.getByRole('button', { name: 'Sign in' }).click()
  await expect(laptop.getByRole('heading', { name: /^Today · /, level: 1 })).toBeVisible()
})

test('V-1: cached admin data is cleared from the device on sign-out', async ({ page }, info) => {
  test.slow() // WebKit on Windows is slow to restore history entries
  const owner = await makeOwner(`v1-${info.project.name}`)
  await signIn(page, owner.email, owner.password)
  await page.evaluate(() => {
    localStorage.setItem('parlour:draft', 'x')
    sessionStorage.setItem('parlour:draft', 'x')
  })
  await page.getByRole('link', { name: 'Settings' }).click()
  await page.getByRole('button', { name: 'Sign out', exact: true }).click()
  await page.waitForURL((u) => u.pathname === '/owner', { waitUntil: 'load' })
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible()
  const left = await page.evaluate(async () => {
    const keys = [...Object.keys(localStorage), ...Object.keys(sessionStorage)].filter((k) =>
      k.startsWith('parlour:'),
    )
    // The e2e TypeScript setup has no DOM types; describe the one browser API used here.
    const idb = (globalThis as unknown as { indexedDB: { databases: () => Promise<{ name?: string }[]> } })
      .indexedDB
    const dbs = (await idb.databases()).map((d) => d.name ?? '')
    return { keys, firestoreDbs: dbs.filter((n) => n.startsWith('firestore/')) }
  })
  expect(left).toEqual({ keys: [], firestoreDbs: [] })
  await page.goBack()
  await page.waitForLoadState('load')
  await expect(page.getByText('This screen arrives with SET-001.')).toHaveCount(0)
  await expect(page.getByRole('navigation', { name: 'Owner' })).toHaveCount(0)
})
