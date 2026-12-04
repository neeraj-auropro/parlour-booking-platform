// Screenshots for a story's PR evidence (UI checklist: 360 px Android + iPhone, light and dark,
// every state). Skipped unless EVIDENCE_DIR is set, e.g.:
//   $env:EVIDENCE_DIR='../execution/.../screenshots'; npm run test:e2e
import { expect, test } from '@playwright/test'

const DIR = process.env.EVIDENCE_DIR ?? ''
const OWNER = { email: process.env.SEED_OWNER_EMAIL ?? '', password: process.env.SEED_OWNER_PASSWORD ?? '' }

test.skip(!DIR, 'set EVIDENCE_DIR to capture screenshots')

for (const scheme of ['light', 'dark'] as const) {
  test(`ACC-001 owner sign-in screens (${scheme})`, async ({ page }, info) => {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
    const shot = (name: string) =>
      page.screenshot({ path: `${DIR}/${info.project.name}-${scheme}-${name}.png`, fullPage: true })
    await page.goto('/owner')
    await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible()
    await shot('1-sign-in')
    await page.getByLabel('Email').fill(OWNER.email)
    await page.getByLabel('Password').fill('wrong-password')
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page.getByRole('alert')).toBeVisible()
    await shot('2-error')
    await page.getByLabel('Password').fill(OWNER.password)
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page.getByRole('heading', { name: 'Today' })).toBeVisible()
    await shot('3-dashboard')
  })
}
