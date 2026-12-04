// ACC-003 end to end on the emulators: a visitor books as a guest with name + mobile number.
import { expect, test } from '@playwright/test'

const FIRESTORE = process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080'

interface FirestoreDoc {
  name: string
  fields: Partial<Record<string, { stringValue?: string; booleanValue?: boolean }>>
}

// Read customers straight from the emulator (`Bearer owner` is the emulator's admin token).
async function customersWithPhone(phone: string) {
  const res = await fetch(
    `http://${FIRESTORE}/v1/projects/demo-parlour/databases/(default)/documents/customers?pageSize=300`,
    { headers: { authorization: 'Bearer owner' } },
  )
  const body = (await res.json()) as { documents?: FirestoreDoc[] }
  return (body.documents ?? []).filter((d) => d.fields.phone?.stringValue === phone)
}

test('AC-2: an invalid number is explained and the booking does not proceed', async ({ page }) => {
  await page.goto('/book/details')
  await page.getByLabel('Name').fill('Sneha')
  await page.getByLabel('Phone (WhatsApp)').fill('58765 43210')
  await page.getByRole('button', { name: 'Review booking' }).click()
  await expect(page.getByText('Mobile numbers start with 6, 7, 8 or 9.')).toBeVisible()
  await expect(page).toHaveURL(/\/book\/details$/)
})

test('AC-1: a guest continues with name and number, signed in anonymously and linked to that number', async ({
  page,
}, info) => {
  const phone = info.project.name === 'android' ? '9000011111' : '9000022222'
  await page.goto('/book/details')
  await expect(page.getByRole('heading', { name: 'Your details' })).toBeVisible()
  await page.getByLabel('Name').fill('Sneha')
  await page.getByLabel('Phone (WhatsApp)').fill(`+91 ${phone.slice(0, 5)} ${phone.slice(5)}`)
  await page.getByRole('button', { name: 'Review booking' }).click()
  await expect(page.getByRole('heading', { name: 'Review & request' })).toBeVisible()
  const saved = await customersWithPhone(phone)
  expect(saved).toHaveLength(1)
  expect(saved[0].fields.name?.stringValue).toBe('Sneha')
  expect(saved[0].fields.guest?.booleanValue).toBe(true)
})
