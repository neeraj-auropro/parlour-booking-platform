// CX-004 end to end on the emulators: offers on the home page with a countdown that removes them when they end,
// and the owner adding, editing and ending one (Settings → Offers). Each test's offers carry the project name
// and are deleted afterwards, so runs and phones never see each other's offers.
import { expect, test, type Page } from '@playwright/test'
import { ADMIN, DOCS } from './support'

const OWNER = { email: process.env.SEED_OWNER_EMAIL ?? '', password: process.env.SEED_OWNER_PASSWORD ?? '' }
// Every test signs in or waits on real time; late in a full Windows run each WebKit action takes seconds.
test.describe.configure({ timeout: 180_000 })

const made: string[] = []

test.afterEach(async () => {
  // Admin REST: offers the test made (by id) and any whose title carries this run's tag.
  const res = await fetch(`${DOCS}/offers?pageSize=300`, { headers: ADMIN })
  const docs =
    ((await res.json()) as { documents?: { name: string; fields: { title?: { stringValue?: string } } }[] })
      .documents ?? []
  const ours = docs
    .filter((d) =>
      made.some((tag) => d.name.endsWith(`/${tag}`) || d.fields.title?.stringValue?.includes(tag)),
    )
    .map((d) => d.name.split('/documents/')[1])
  for (const path of ours) await fetch(`${DOCS}/${path}`, { method: 'DELETE', headers: ADMIN })
  made.length = 0
})

async function putOffer(id: string, title: string, endsAt: Date) {
  made.push(id)
  const res = await fetch(`${DOCS}/offers/${id}`, {
    method: 'PATCH',
    headers: ADMIN,
    body: JSON.stringify({
      fields: { title: { stringValue: title }, endsAt: { timestampValue: endsAt.toISOString() } },
    }),
  })
  expect(res.ok, await res.text()).toBe(true)
}

const offerCard = (page: Page, title: string) =>
  page.getByRole('region', { name: 'Offers' }).getByRole('article').filter({ hasText: title })

/** The parlour's date `days` from now, as the date field wants it. */
const parlourDay = (days: number) =>
  new Date(Date.now() + days * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })

test('AC-1: an active offer shows on the home page with a countdown, and disappears on its own after it ends', async ({
  page,
}, info) => {
  const tag = `ac1-${info.project.name}`
  const title = `Festive facial week (${tag})`
  const brief = `Last-minute threading (${tag})`
  await putOffer(`${tag}-long`, title, new Date(Date.now() + (2 * 24 + 4) * 3_600_000 + 30 * 60_000))
  await page.goto('/')
  const card = offerCard(page, title)
  await expect(card).toContainText('Ends in 2 days 4 hrs')
  await expect(card.getByRole('link', { name: `See: ${title}` })).toHaveAttribute('href', '/menu')
  await page.screenshot({
    path: `test-results/evidence/CX-004-home-offer-${info.project.name}.png`,
    fullPage: true,
  })
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.screenshot({
    path: `test-results/evidence/CX-004-home-offer-dark-${info.project.name}.png`,
    fullPage: true,
  })
  await page.emulateMedia({ colorScheme: 'light' })

  // One ending in under a minute: shown, then gone without a reload. 45 s leaves room for a slow write and reload
  // late in a full run, and still reads "less than a minute".
  await putOffer(`${tag}-brief`, brief, new Date(Date.now() + 45_000))
  await page.reload()
  await expect(offerCard(page, brief)).toContainText('Ends in less than a minute')
  await expect(offerCard(page, brief)).toHaveCount(0, { timeout: 60_000 })
  await expect(offerCard(page, title)).toBeVisible()
})

test('V-1: the owner creates, edits and ends an offer, and the home page follows', async ({
  page,
  browser,
}, info) => {
  const tag = `v1-${info.project.name}`
  made.push(tag)
  const title = `Bridal trial 10% off (${tag})`
  const edited = `Bridal trial 15% off (${tag})`

  await page.goto('/owner/settings/offers')
  await page.getByLabel('Email').fill(OWNER.email)
  await page.getByLabel('Password').fill(OWNER.password)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('heading', { name: 'Offers', level: 1 })).toBeVisible()

  // Create
  await page.getByRole('button', { name: 'Add an offer' }).click()
  await page.getByRole('textbox', { name: 'Offer', exact: true }).fill(title)
  await page.getByLabel('Last day').fill(parlourDay(3))
  await page.getByRole('button', { name: 'Save offer' }).click()
  await expect(page.getByRole('status')).toHaveText('Offer added.')
  const running = page.getByRole('region', { name: 'Running now' })
  await expect(running.getByRole('listitem').filter({ hasText: title })).toContainText(/Ends in 3 days/)
  await page.screenshot({
    path: `test-results/evidence/CX-004-owner-offers-${info.project.name}.png`,
    fullPage: true,
  })

  const customer = await browser.newPage()
  try {
    await customer.goto('/')
    await expect(offerCard(customer, title)).toContainText(/Ends in 3 days/)

    // Edit: a new title and a later last day.
    await page.getByRole('button', { name: `Edit: ${title}` }).click()
    await page.getByRole('textbox', { name: 'Offer', exact: true }).fill(edited)
    await page.getByLabel('Last day').fill(parlourDay(5))
    await page.getByRole('button', { name: 'Save changes' }).click()
    await expect(page.getByRole('status')).toHaveText('Offer updated.')
    await customer.reload()
    await expect(offerCard(customer, edited)).toContainText(/Ends in 5 days/)
    await expect(offerCard(customer, title)).toHaveCount(0)

    // End now, after confirming: it leaves Running now and the home page.
    await page.getByRole('button', { name: `End now: ${edited}` }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'End offer' }).click()
    await expect(page.getByRole('status')).toHaveText('Offer ended.')
    await expect(page.getByRole('region', { name: 'Ended' }).getByText(edited)).toBeVisible()
    await expect(running.getByText(edited)).toHaveCount(0)
    await customer.reload()
    await expect(customer.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(offerCard(customer, edited)).toHaveCount(0)
  } finally {
    await customer.close()
  }
})

test('the offers card is reachable by keyboard, with no console errors', async ({ page }, info) => {
  const tag = `keys-${info.project.name}`
  const title = `Keyboard offer (${tag})`
  await putOffer(tag, title, new Date(Date.now() + 3 * 86_400_000))
  const problems: string[] = []
  page.on('console', (m) => {
    if (
      (m.type() === 'error' || m.type() === 'warning') &&
      !m.text().includes('rewinding of the data stream')
    )
      problems.push(m.text())
  })
  await page.goto('/')
  const see = offerCard(page, title).getByRole('link', { name: `See: ${title}` })
  await expect(see).toBeVisible()
  if (info.project.name === 'android') {
    // Playwright's WebKit leaves links out of Tab, as Safari does; Chromium proves the keyboard path.
    const focused = page.locator(`a:focus[aria-label="See: ${title}"]`)
    for (let i = 0; i < 30 && (await focused.count()) === 0; i++) await page.keyboard.press('Tab')
    await expect(see).toBeFocused()
    await expect(see).not.toHaveCSS('outline-style', 'none')
    await page.keyboard.press('Enter')
  } else await see.click()
  await expect(page).toHaveURL(/\/menu$/)
  expect(problems).toEqual([])
})
