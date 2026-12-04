// npm run seed — fill the LOCAL emulators with sample data and an owner account (FND-006).
// Refuses to run against anything but a `demo-` project, so it can never touch real data.
// Start the emulators first: npm run emulators
import { existsSync } from 'node:fs'
import { initializeTestEnvironment } from '@firebase/rules-unit-testing'
import { doc, setDoc, Timestamp } from 'firebase/firestore'
import { categories, offers, packages, services, settings } from './sample-data.mjs'

if (existsSync('.env')) process.loadEnvFile('.env') // values already in the environment win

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

async function authCall(method, body) {
  const res = await fetch(
    `http://${authHost}/identitytoolkit.googleapis.com/v1/accounts:${method}?key=demo-api-key`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ...body, returnSecureToken: true }),
    },
  )
  return { ok: res.ok, data: await res.json() }
}

// Owner account in the Auth emulator: create it, or find it if it already exists.
let owner = await authCall('signUp', { email, password })
if (!owner.ok && owner.data?.error?.message === 'EMAIL_EXISTS')
  owner = await authCall('signInWithPassword', { email, password })
if (!owner.ok) {
  console.error(
    'Could not create the owner in the Auth emulator. Is `npm run emulators` running?',
    owner.data,
  )
  process.exit(1)
}
const ownerUid = owner.data.localId

const [host, port] = firestoreHost.split(':')
const env = await initializeTestEnvironment({ projectId, firestore: { host, port: Number(port) } })
try {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore()
    const put = (path, data) => setDoc(doc(db, path), data)
    await put('settings/parlour', settings)
    for (const { id, ...c } of categories) await put(`categories/${id}`, c)
    for (const { id, ...s } of services) await put(`services/${id}`, s)
    for (const { id, ...p } of packages) await put(`packages/${id}`, p)
    for (const { id, daysLeft, ...o } of offers)
      await put(`offers/${id}`, { ...o, endsAt: Timestamp.fromMillis(Date.now() + daysLeft * 86_400_000) })
    await put(`users/${ownerUid}`, { role: 'owner', email })
  })
} finally {
  await env.cleanup()
}

console.log(
  `Seeded ${projectId}: ${services.length} services, ${categories.length} categories, ${packages.length} packages, ` +
    `hours for 7 days, owner ${email} (uid ${ownerUid}).`,
)
