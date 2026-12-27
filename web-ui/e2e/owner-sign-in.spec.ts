// ACC-001 end to end on the emulators (seeded owner), at phone sizes (Android Chrome 360 px and
// iPhone Safari). Run: npm run test:e2e
import { expect, test } from '@playwright/test'

const OWNER = { email: process.env.SEED_OWNER_EMAIL ?? '', password: process.env.SEED_OWNER_PASSWORD ?? '' }
const AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST ?? '127.0.0.1:9099'

async function signIn(page: import('@playwright/test').Page, email: string, password: string) {
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill(password)
  await page.getByRole('button', { name: 'Sign in' }).click()
}

test('AC-1: the owner stays signed in after reloading', async ({ page }) => {
  const errors: string[] = []
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.goto('/owner')
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible()
  await signIn(page, OWNER.email, OWNER.password)
  await expect(page.getByRole('heading', { name: /^Today · /, level: 1 })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { name: /^Today · /, level: 1 })).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Owner' })).toBeVisible()
  expect(errors).toEqual([])
})

test('V-2: a wrong password shows the plain message', async ({ page }) => {
  await page.goto('/owner')
  await signIn(page, OWNER.email, 'definitely-wrong')
  await expect(page.getByRole('alert')).toHaveText('Email or password is incorrect.')
  await expect(page.getByRole('heading', { name: /^Today · /, level: 1 })).toHaveCount(0)
})

test('AC-2: another account opening an admin page sees the customer home', async ({ page }, info) => {
  const email = `customer-${info.project.name}-${String(Date.now())}@parlour.test`
  const res = await fetch(
    `http://${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-api-key`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, password: 'customer-pass-123', returnSecureToken: true }),
    },
  )
  expect(res.ok).toBe(true)
  await page.goto('/owner/requests')
  await signIn(page, email, 'customer-pass-123')
  // the customer home (CX-001)
  await expect(page.getByRole('link', { name: 'Book now' })).toBeVisible()
  await expect(page).toHaveURL(new URL('/', page.url()).href) // exactly the customer home
  await expect(page.getByRole('navigation', { name: 'Owner' })).toHaveCount(0)
})
