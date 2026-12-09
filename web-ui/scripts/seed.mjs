// npm run seed — fill the LOCAL emulators with sample data and an owner account (FND-006).
// Refuses to run against anything but a `demo-` project, so it can never touch real data.
// Start the emulators first: npm run emulators
import { existsSync } from 'node:fs'
import { initializeTestEnvironment } from '@firebase/rules-unit-testing'
import { collection, deleteDoc, doc, getDocs, setDoc, Timestamp } from 'firebase/firestore'
import { categories, offers, packages, services, settings, slots } from './sample-data.mjs'

// values already in the environment win; without a .env the committed demo values are used
process.loadEnvFile(existsSync('.env') ? '.env' : '.env.example')

const projectId = process.env.VITE_FIREBASE_PROJECT_ID ?? ''
const email = process.env.SEED_OWNER_EMAIL ?? ''
const password = process.env.SEED_OWNER_PASSWORD ?? ''
const firestoreHost = process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080'
const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST ?? '127.0.0.1:9099'

if (!projectId.startsWith('demo-')) {
  console.error(
    `Seed only runs against the emulators with a demo- project (got "${projectId}"). Copy .env.example to .env.`,
  )
  process.exit(1)
}
if (!email || !password) {
  console.error('Set SEED_OWNER_EMAIL and SEED_OWNER_PASSWORD (see .env.example).')
  process.exit(1)
}

// Owner account: the seed RESETS the demo project's accounts in the Auth emulator (emulator-only
// endpoints, `Bearer owner` is the emulator's admin token), then creates the owner fresh. So a
// changed email or password in .env never leaves a stale second owner behind.
async function emulatorAuth(method, path, body) {
  const res = await fetch(`http://${authHost}${path}`, {
    method,
    headers: { 'content-type': 'application/json', authorization: 'Bearer owner' },
    body: body ? JSON.stringify(body) : undefined,
  })
  return { ok: res.ok, data: res.status === 204 ? {} : await res.json() }
}

let ownerUid
try {
  await emulatorAuth('DELETE', `/emulator/v1/projects/${projectId}/accounts`)
  const created = await emulatorAuth(
    'POST',
    `/identitytoolkit.googleapis.com/v1/projects/${projectId}/accounts`,
    {
      email,
      password,
    },
  )
  if (!created.ok) throw new Error(JSON.stringify(created.data))
  ownerUid = created.data.localId
} catch (e) {
  console.error('Could not reach the Auth emulator or create the owner. Is `npm run emulators` running?', e)
  process.exit(1)
}

const [host, port] = firestoreHost.split(':')
const env = await initializeTestEnvironment({ projectId, firestore: { host, port: Number(port) } })
try {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore()
    const put = (path, data) => setDoc(doc(db, path), data)
    // Remove sample documents that are no longer in sample-data.mjs, and every old owner record.
    for (const [name, items] of [
      ['categories', categories],
      ['services', services],
      ['packages', packages],
      ['offers', offers],
    ]) {
      const keep = new Set(items.map((i) => i.id))
      for (const d of (await getDocs(collection(db, name))).docs) if (!keep.has(d.id)) await deleteDoc(d.ref)
    }
    for (const d of (await getDocs(collection(db, 'users'))).docs)
      if (d.data().role === 'owner') await deleteDoc(d.ref)
    await put('settings/parlour', settings)
    for (const { id, ...c } of categories) await put(`categories/${id}`, c)
    for (const { id, ...s } of services) await put(`services/${id}`, s)
    for (const { id, ...p } of packages) await put(`packages/${id}`, p)
    for (const { id, daysLeft, ...o } of offers)
      await put(`offers/${id}`, { ...o, endsAt: Timestamp.fromMillis(Date.now() + daysLeft * 86_400_000) })
    for (const { id, ...day } of slots) await put(`slots/${id}`, day)
    await put(`users/${ownerUid}`, { role: 'owner', email })
  })
} finally {
  await env.cleanup()
}

console.log(
  `Seeded ${projectId}: ${services.length} services, ${categories.length} categories, ${packages.length} packages, ` +
    `hours for 7 days, owner ${email} (uid ${ownerUid}).`,
)
