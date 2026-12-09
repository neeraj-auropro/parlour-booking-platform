// ACC-005 end to end on the emulators, at phone sizes. Run: npm run test:e2e
import { expect, test } from '@playwright/test'
import { DOCS, googlePopup, ownerToken, someone, storedUser } from './support'

test("AC-1: she edits and saves her profile and the change shows everywhere her name appears, including the owner's view", async ({
  page,
}, info) => {
  test.slow() // sign-in, save, reload and a second page: long on WebKit
  await page.goto('/me')
  await googlePopup(page, 'Continue with Google', someone(`profile-${info.project.name}`))
  await expect(page.getByRole('heading', { name: 'Profile' })).toBeVisible()
  await expect(page.getByLabel('Name')).toHaveValue('Priya Sharma')
  await page.getByLabel('Name').fill('Priya Reddy')
  await page.getByLabel('Phone (WhatsApp)').fill('91234 56780')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('Saved.')).toBeVisible()

  // After a reload the profile shows the saved details…
  await page.reload()
  await expect(page.getByLabel('Name')).toHaveValue('Priya Reddy')
  await expect(page.getByTestId('profile-name')).toHaveText('Priya Reddy')
  // …the booking step starts from them…
  await page.goto('/book/details')
  await expect(page.getByLabel('Name')).toHaveValue('Priya Reddy')
  await expect(page.getByLabel('Phone (WhatsApp)')).toHaveValue('91234 56780')
  // …and the owner, signed in on her phone, reads the same new name.
  const uid = (await storedUser(page))?.uid ?? ''
  const res = await fetch(`${DOCS}/customers/${uid}`, {
    headers: { authorization: `Bearer ${await ownerToken()}` },
  })
  expect(res.status).toBe(200)
  const doc = (await res.json()) as {
    fields: { name: { stringValue: string }; phone: { stringValue: string } }
  }
  expect(doc.fields.name.stringValue).toBe('Priya Reddy')
  expect(doc.fields.phone.stringValue).toBe('9123456780')
})

test("V-1: a customer can never change her own role or another customer's profile", async ({
  page,
}, info) => {
  test.slow() // the emulator's Google window is slow on WebKit
  await page.goto('/me')
  await googlePopup(page, 'Continue with Google', someone(`v1-${info.project.name}`))
  await expect(page.getByRole('heading', { name: 'Profile' })).toBeVisible()
  const me = await storedUser(page)
  const auth = { 'content-type': 'application/json', authorization: `Bearer ${me?.token ?? ''}` }
  // Straight to the database with her own sign-in, no app code involved.
  const role = await fetch(`${DOCS}/users/${me?.uid ?? ''}?updateMask.fieldPaths=role`, {
    method: 'PATCH',
    headers: auth,
    body: JSON.stringify({ fields: { role: { stringValue: 'owner' } } }),
  })
  expect(role.status).toBe(403)
  const other = await fetch(`${DOCS}/customers/someone-else?updateMask.fieldPaths=name`, {
    method: 'PATCH',
    headers: auth,
    body: JSON.stringify({ fields: { name: { stringValue: 'Hacked' } } }),
  })
  expect(other.status).toBe(403)
})
