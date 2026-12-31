// LNG-001 end to end on the emulators: choosing English or Telugu. Run: npm run test:e2e
import { expect, test, type Page } from '@playwright/test'
import { translate } from '../src/i18n/catalogue'
import { DOCS, googlePopup, ownerToken, someone, storedUser } from './support'

const te = (key: Parameters<typeof translate>[1]) => translate('te', key)

async function teluguHome(page: Page) {
  await expect(page.getByRole('link', { name: te('home.bookNow') })).toBeVisible()
  await expect(page.getByRole('navigation', { name: te('nav.mainLabel') })).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('lang', 'te')
}
async function englishHome(page: Page) {
  await expect(page.getByRole('link', { name: 'Book now' })).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
}

test.describe('AC-1: a Telugu phone', () => {
  test.use({ locale: 'te-IN' })
  test('AC-1: a first visit from a phone set to Telugu opens in Telugu', async ({ page }) => {
    await page.goto('/')
    await teluguHome(page)
  })
})

test.describe('AC-1: an English phone', () => {
  test.use({ locale: 'en-IN' })
  test('AC-1: a first visit from a phone set to English opens in English', async ({ page }) => {
    await page.goto('/')
    await englishHome(page)
  })
})

test('AC-2: the header button switches the language at once, with no reload; the Me row switches back', async ({
  page,
}) => {
  await page.goto('/')
  await englishHome(page)
  await page.evaluate('window.stayed = true')
  await page.getByRole('button', { name: /^Language: English/ }).click()
  await page.getByRole('menuitemradio', { name: 'తెలుగు' }).click()
  await teluguHome(page)
  // V-4: lang follows the switch; no reload happened (the marker survived)
  expect(await page.evaluate('window.stayed')).toBe(true)
  await page.getByRole('link', { name: te('nav.me') }).click()
  const row = page.getByRole('radiogroup', { name: te('lang.rowLabel') })
  await row.getByText('English').click()
  await expect(page.getByRole('radiogroup', { name: 'Language' })).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  expect(await page.evaluate('window.stayed')).toBe(true)
})

test('AC-3: the choice is remembered on this phone for the next visit', async ({ page, context }) => {
  await page.goto('/')
  await page.getByRole('button', { name: /^Language: English/ }).click()
  await page.getByRole('menuitemradio', { name: 'తెలుగు' }).click()
  await teluguHome(page)
  const next = await context.newPage()
  await next.goto('/')
  await teluguHome(next)
})

test('AC-4: a signed-in customer’s choice is saved on her record and wins on a phone set to English; V-2: sign-out keeps it', async ({
  page,
  browser,
}, info) => {
  test.slow() // Google sign-in, a save and reloads: long on WebKit
  await page.goto('/me')
  await googlePopup(page, 'Continue with Google', someone(`lng-${info.project.name}`))
  await expect(page.getByRole('heading', { name: 'Profile' })).toBeVisible()
  // her record (ACC-005): name and number saved
  await page.getByLabel('Phone (WhatsApp)').fill('91234 56780')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('Saved.')).toBeVisible()

  await page.getByRole('radiogroup', { name: 'Language' }).getByText('తెలుగు').click()
  await expect(page.locator('html')).toHaveAttribute('lang', 'te')
  const uid = (await storedUser(page))?.uid ?? ''
  const token = await ownerToken()
  await expect
    .poll(async () => {
      const res = await fetch(`${DOCS}/customers/${uid}`, { headers: { authorization: `Bearer ${token}` } })
      const doc = (await res.json()) as { fields?: { language?: { stringValue?: string } } }
      return doc.fields?.language?.stringValue
    })
    .toBe('te')

  // Another phone set to English, where she is signed in too: a new browser with her sign-in only (the auth store
  // in IndexedDB), an English browser and an English choice on that phone. Her record says Telugu → Telugu.
  const signIn = await page.context().storageState({ indexedDB: true })
  const { viewport, userAgent, isMobile, hasTouch, deviceScaleFactor } = info.project.use
  const other = await browser.newContext({
    viewport,
    userAgent,
    isMobile,
    hasTouch,
    deviceScaleFactor,
    locale: 'en-IN',
    storageState: { cookies: [], origins: signIn.origins.map((o) => ({ ...o, localStorage: [] })) },
  })
  try {
    const phone = await other.newPage()
    await phone.addInitScript(
      "if (!sessionStorage.getItem('set')) { localStorage.setItem('parlour-lang', 'en'); sessionStorage.setItem('set', '1') }",
    )
    await phone.goto(new URL('/', page.url()).toString())
    await teluguHome(phone)
    await expect.poll(() => phone.evaluate("localStorage.getItem('parlour-lang')")).toBe('te')
  } finally {
    await other.close()
  }

  // V-2: signing out keeps the language on this phone.
  await page.goto('/me')
  await page.getByRole('button', { name: te('common.signOut') }).click()
  await expect(page.getByRole('button', { name: te('signIn.google') })).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('lang', 'te')
  await expect(page.getByRole('radiogroup', { name: te('lang.rowLabel') })).toBeVisible()
})
