// CX-013 on both phone projects (dev server): iPhone Safari gets the Share → Add to Home Screen steps (AC-2);
// Android Chrome gets an Install button only when Chrome offers installation, and the button replays that offer
// (AC-1). The real offer needs the production build's service worker: e2e/install.spec.ts checks installability.
import { expect, test } from '@playwright/test'

test('AC-2: on iPhone Safari, Install shows the Share → Add to Home Screen steps', async ({ page }, info) => {
  await page.goto('/')
  await expect(page.getByRole('link', { name: 'Book now' })).toBeVisible()
  const banner = page.getByRole('region', { name: 'Add to home screen' })
  if (info.project.name !== 'iphone') {
    // Android: no help steps, and no banner at all until Chrome offers installation.
    await expect(banner).toHaveCount(0)
    return
  }
  await banner.getByRole('button', { name: 'Install' }).click()
  const help = page.getByRole('dialog', { name: 'Add to your home screen' })
  await expect(help).toContainText(
    "Tap Share (the square with an arrow). On newer iPhones it's in the ••• menu.",
  )
  await expect(help).toContainText('Scroll down and tap Add to Home Screen.')
  await expect(help).toContainText('Tap Add. The app opens from your home screen like any other.')
  await help.getByRole('button', { name: 'Got it' }).click()
  await expect(help).toHaveCount(0)
})

test("AC-1: when Chrome offers installation, Install opens Chrome's install dialog", async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('link', { name: 'Book now' })).toBeVisible()
  // Chrome's offer, as it fires it: the page keeps it (preventDefault) and replays it from its own button.
  const kept = await page.evaluate(`(() => {
    const e = new Event('beforeinstallprompt', { cancelable: true })
    window.prompted = 0
    e.prompt = () => { window.prompted += 1; return Promise.resolve() }
    e.userChoice = Promise.resolve({ outcome: 'accepted' })
    window.dispatchEvent(e)
    return e.defaultPrevented
  })()`)
  expect(kept).toBe(true)
  const banner = page.getByRole('region', { name: 'Add to home screen' })
  await banner.getByRole('button', { name: 'Install' }).click()
  expect(await page.evaluate('window.prompted')).toBe(1)
  // Once accepted the banner goes (also on iPhone, where this event never fires for real).
  await expect(banner).toHaveCount(0)
})
