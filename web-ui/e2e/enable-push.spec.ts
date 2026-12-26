// NTF-003 end to end on the emulators: right after a request she is offered notifications once (Android Chrome); on
// iPhone Safari she is shown how to add the app to the home screen first; declining never blocks anything.
import { expect, test, type Page } from '@playwright/test'
import { timeLabel } from '../src/booking/availability'
import { shortDate } from '../src/booking/blocks'
import { ADMIN, DOCS, testDay } from './support'

const DAY = testDay()
const made: string[] = []

test.afterEach(async () => {
  for (const path of made.splice(0)) await fetch(`${DOCS}/${path}`, { method: 'DELETE', headers: ADMIN })
  await fetch(`${DOCS}/slots/${DAY}`, { method: 'DELETE', headers: ADMIN })
})

async function request(page: Page, time: string) {
  await page.goto('/menu')
  await page.getByRole('button', { name: /^Fruit facial/ }).click()
  await page.getByRole('link', { name: 'Pick a time' }).click()
  await page
    .getByRole('group', { name: 'Day' })
    .getByRole('button', { name: shortDate(DAY).split(' ').slice(0, 2).join(' ') })
    .click()
  await page
    .getByRole('group', { name: 'Free times' })
    .getByRole('button', { name: timeLabel(time), exact: true })
    .click()
  await page.getByRole('link', { name: 'Continue' }).click()
  await page.getByLabel('Name').fill('Divya')
  await page.getByLabel('Phone (WhatsApp)').fill('98765 43210')
  await page.getByRole('button', { name: 'Review booking' }).click()
  await page.getByRole('button', { name: 'Request booking' }).click()
  await expect(page.getByRole('heading', { name: 'Waiting for the parlour to confirm' })).toBeVisible()
  const id = new URL(page.url()).pathname.split('/').pop() ?? ''
  made.push(`bookings/${id}`, `notifications/owner/items/${id}_requested`)
}

// Headless Chromium reports notifications as already blocked and Playwright cannot answer a real permission prompt,
// so these tests give the page a stand-in Notification API: not asked yet, and "Allow" when asked. Re-installed on
// every load, so after a reload only her remembered choice can stop the offer.
const PHONE_THAT_WILL_ALLOW = `(() => {
  const N = function () {}
  N.permission = 'default'
  N.requestPermission = () => { N.permission = 'granted'; return Promise.resolve('granted') }
  Object.defineProperty(window, 'Notification', { value: N, configurable: true, writable: true })
})()`

const evidence = (name: string) => `test-results/evidence/NTF-003-${name}-${test.info().project.name}.png`

test('AC-1: right after a request she is offered notifications with a reason; her choice is remembered', async ({
  page,
}) => {
  test.skip(test.info().project.name !== 'android', 'Android Chrome offer (iPhone Safari: AC-2)')
  test.slow()
  await page.addInitScript(PHONE_THAT_WILL_ALLOW)
  await request(page, '12:30')
  const offer = page.getByRole('region', { name: "Get notified when it's confirmed" })
  await expect(offer).toContainText('Allow notifications so this phone can alert you')
  await page.screenshot({ path: evidence('offer'), fullPage: true })
  // She allows it in the browser's prompt.
  await offer.getByRole('button', { name: 'Turn on' }).click()
  await expect(
    page.getByRole('status').filter({ hasText: 'Notifications allowed on this phone.' }),
  ).toBeVisible()
  await page.screenshot({ path: evidence('on'), fullPage: true })
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Waiting for the parlour to confirm' })).toBeVisible()
  await expect(offer).toHaveCount(0)
})

test('V-1: declining never blocks booking or hides the in-app bell, and she is not asked again', async ({
  page,
}) => {
  test.skip(test.info().project.name !== 'android', 'Android Chrome offer')
  test.slow()
  await page.addInitScript(PHONE_THAT_WILL_ALLOW)
  await request(page, '12:00')
  const offer = page.getByRole('region', { name: "Get notified when it's confirmed" })
  await offer.getByRole('button', { name: 'Not now' }).click()
  await expect(offer).toHaveCount(0)
  await expect(page.getByRole('link', { name: /^Notifications/ })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Cancel booking' })).toBeEnabled()
  // She can still book another time.
  await request(page, '14:30')
  await expect(offer).toHaveCount(0)
  await expect(page.getByRole('link', { name: /^Notifications/ })).toBeVisible()
})

test('AC-2: on iPhone Safari (not on the home screen) she is shown how to add the app first', async ({
  page,
}) => {
  test.skip(test.info().project.name !== 'iphone', 'iPhone Safari')
  test.slow()
  await request(page, '15:00')
  const steps = page.getByRole('region', { name: 'Get notified on iPhone' })
  await expect(steps).toContainText('Choose Add to Home Screen.')
  await expect(page.getByRole('button', { name: 'Turn on' })).toHaveCount(0)
  await page.screenshot({ path: evidence('iphone-steps'), fullPage: true })
  await steps.getByRole('button', { name: 'Got it' }).click()
  await expect(steps).toHaveCount(0)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Waiting for the parlour to confirm' })).toBeVisible()
  await expect(steps).toHaveCount(0)
})
