// ADM-003 end to end on the emulators (seeded owner), at phone sizes: the owner finds a customer by name or
// number and sees her visit count and last visit (C-086: Done bookings only).
import { expect, test } from '@playwright/test'
import { ADMIN, DOCS } from './support'

const OWNER = { email: process.env.SEED_OWNER_EMAIL ?? '', password: process.env.SEED_OWNER_PASSWORD ?? '' }
const made: string[] = []

async function put(path: string, fields: object) {
  made.push(path)
  const res = await fetch(`${DOCS}/${path}`, {
    method: 'PATCH',
    headers: ADMIN,
    body: JSON.stringify({ fields }),
  })
  expect(res.ok).toBe(true)
}
const s = (v: string) => ({ stringValue: v })

test.afterEach(async () => {
  for (const path of made.splice(0)) await fetch(`${DOCS}/${path}`, { method: 'DELETE', headers: ADMIN })
})

test('AC-1: the owner searches by name or number and sees visits and the last visit date', async ({
  page,
}, info) => {
  // Names and numbers unique to this run and project, so other specs' customers never match.
  const tag = `${info.project.name}${String(Date.now()).slice(-6)}`
  const phone = `9${String(Date.now()).slice(-9)}`
  const meera = `Meera ${tag}`
  const kavya = `Kavya ${tag}`
  await put(`customers/adm3-a-${tag}`, { name: s(meera), phone: s(phone) })
  await put(`customers/adm3-b-${tag}`, { name: s(kavya), phone: s('9000000001') })
  const visit = (id: string, customer: string, date: string, status: string) =>
    put(`bookings/${id}-${tag}`, {
      customerId: s(customer),
      status: s(status),
      date: s(date),
      start: s('10:00'),
    })
  await visit('adm3-1', `adm3-a-${tag}`, '2026-11-15', 'done')
  await visit('adm3-2', `adm3-a-${tag}`, '2026-10-18', 'done')
  // A no-show and a cancelled booking are not visits (no owner queue lists either, so other specs never see them).
  await visit('adm3-3', `adm3-a-${tag}`, '2026-12-20', 'no-show')
  await visit('adm3-4', `adm3-b-${tag}`, '2026-12-21', 'cancelled')

  await page.goto('/owner')
  await page.getByLabel('Email').fill(OWNER.email)
  await page.getByLabel('Password').fill(OWNER.password)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.getByRole('link', { name: 'Customers' }).click()
  await expect(page.getByRole('heading', { name: 'Customers', level: 1 })).toBeVisible()
  const list = page.getByRole('list', { name: 'Customers' })
  const search = page.getByRole('searchbox', { name: 'Search' })

  await search.fill(tag)
  await expect(list.getByRole('listitem')).toHaveText([
    new RegExp(`${meera}2 visits · last 15 Nov`),
    new RegExp(`${kavya}No visits yet`),
  ])
  await search.fill(`+91 ${phone.slice(0, 5)} ${phone.slice(5)}`)
  await expect(list.getByRole('listitem')).toHaveText([new RegExp(`${meera}2 visits · last 15 Nov`)])
  await search.fill(kavya.toUpperCase())
  await expect(list.getByRole('listitem')).toHaveText([new RegExp(`${kavya}No visits yet`)])
  // The initial sits in a round avatar (a square box), as in the prototype. It comes first; the row's "›" (ADM-004)
  // is hidden from screen readers too.
  const avatar = await list
    .getByRole('listitem')
    .first()
    .locator('[aria-hidden="true"]')
    .first()
    .boundingBox()
  expect(avatar?.width).toBeGreaterThan(40)
  expect(avatar?.width).toBe(avatar?.height)
  // Phone width: nothing scrolls sideways.
  expect(await page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')).toBe(true)
})
