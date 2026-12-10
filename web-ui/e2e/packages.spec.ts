// SET-005 end to end on the emulators (seeded owner, services and packages), at phone sizes.
import { expect, test, type Page } from '@playwright/test'
import { packageView, type Package } from '../src/booking/packages'
import type { Category } from '../src/owner/categories/categoryStore'
import type { Service } from '../src/owner/services/serviceStore'
import { ADMIN, DOCS } from './support'

const OWNER = { email: process.env.SEED_OWNER_EMAIL ?? '', password: process.env.SEED_OWNER_PASSWORD ?? '' }

type Value = {
  stringValue?: string
  integerValue?: string
  booleanValue?: boolean
  arrayValue?: { values?: Value[] }
}
type Doc = { name: string; fields: Record<string, Value> }

const plain = (v: Value): unknown =>
  v.stringValue ??
  (v.integerValue !== undefined ? Number(v.integerValue) : undefined) ??
  v.booleanValue ??
  (v.arrayValue ? (v.arrayValue.values ?? []).map(plain) : undefined)

/** A collection exactly as a customer (no sign-in) reads it. */
async function publicList<T>(name: string): Promise<T[]> {
  const body = (await (await fetch(`${DOCS}/${name}?pageSize=100`)).json()) as { documents?: Doc[] }
  return (body.documents ?? []).map(
    (d) =>
      ({
        id: d.name.split('/').pop(),
        ...Object.fromEntries(Object.entries(d.fields).map(([k, v]) => [k, plain(v)])),
      }) as T,
  )
}

/** What a customer would see of a package, from the data they can read (C-027: BKG-001 uses packageView). */
async function customerView(name: string) {
  const [packages, services, categories] = await Promise.all([
    publicList<Package>('packages'),
    publicList<Service>('services'),
    publicList<Category>('categories'),
  ])
  const pkg = packages.find((p) => p.name === name)
  return pkg ? packageView(pkg, services, categories) : undefined
}

async function setVisible(serviceId: string, visible: boolean) {
  const res = await fetch(`${DOCS}/services/${serviceId}?updateMask.fieldPaths=visible`, {
    method: 'PATCH',
    headers: ADMIN,
    body: JSON.stringify({ fields: { visible: { booleanValue: visible } } }),
  })
  expect(res.ok).toBe(true)
}

async function signIn(page: Page) {
  await page.goto('/owner/settings/packages')
  await page.getByLabel('Email').fill(OWNER.email)
  await page.getByLabel('Password').fill(OWNER.password)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('heading', { name: 'Packages', level: 1 })).toBeVisible()
}

test('AC-1: the owner creates a package from existing services with a package price → customers see what is included, the total duration and the saving', async ({
  page,
}, info) => {
  test.slow()
  const name = `Glow duo ${info.project.name}`
  await signIn(page)
  await page.getByRole('button', { name: 'Add a package' }).click()
  await page.getByLabel('Name').fill(name)
  await page.getByLabel('Package price (₹)').fill('1800')
  await page.getByRole('checkbox', { name: /Fruit facial/ }).check()
  await page.getByRole('checkbox', { name: /Hair spa/ }).check()
  await expect(page.getByText('Full price ₹2,100 · 2 hr · customers save ₹300')).toBeVisible()
  await page.getByRole('button', { name: 'Save package' }).click()
  await expect(page.getByRole('heading', { name, level: 2 })).toBeVisible()

  await expect.poll(async () => (await customerView(name))?.shown).toBe(true)
  const view = await customerView(name)
  expect(view?.items.map((i) => i.name)).toEqual(['Fruit facial', 'Hair spa'])
  expect(view?.minutes).toBe(120)
  expect(view?.saving).toBe(300)
})

test('V-1: a package whose included service is hidden is hidden too, with a note shown to the owner', async ({
  page,
}) => {
  test.slow()
  await signIn(page)
  const card = page
    .getByRole('listitem')
    .filter({ has: page.getByRole('heading', { name: 'Festival ready' }) })
  await expect(card.getByText(/Hidden from customers/)).toHaveCount(0)
  expect((await customerView('Festival ready'))?.shown).toBe(true)
  await setVisible('s2', false) // Upper lip, part of Festival ready
  try {
    await expect(
      card.getByText('Hidden from customers: includes Upper lip, which is not on the menu.'),
    ).toBeVisible()
    await expect.poll(async () => (await customerView('Festival ready'))?.shown).toBe(false)
  } finally {
    await setVisible('s2', true)
  }
  await expect(card.getByText(/Hidden from customers/)).toHaveCount(0)
})
