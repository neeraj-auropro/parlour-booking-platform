// Go-live P1: the launch seed writes the parlour's details once, refuses to touch existing data without --force,
// and gets its access token from the Firebase CLI's own login. Emulator only: npm run test:rules
// (the guards and checks that need no emulator are in tests/unit/launch-seed.test.ts).
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestContext,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import * as launch from '../../scripts/launch-data.mjs'

type Db = ReturnType<RulesTestContext['firestore']>

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const PROJECT = 'demo-parlour'
let env: RulesTestEnvironment

function launchSeed(...args: string[]) {
  return spawnSync(
    process.execPath,
    ['scripts/launch-seed.mjs', '--project', PROJECT, '--emulator', ...args],
    {
      cwd: WEB,
      encoding: 'utf8',
      env: process.env,
    },
  )
}

const asAdmin = async <T>(f: (db: Db) => Promise<T>): Promise<T> => {
  let out: T | undefined
  await env.withSecurityRulesDisabled(async (ctx) => {
    out = await f(ctx.firestore())
  })
  return out as T
}
const ids = (db: Db, c: string) =>
  db
    .collection(c)
    .get()
    .then((s) => s.docs.map((d) => d.id).sort())

beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: PROJECT })
})
beforeEach(async () => {
  await env.clearFirestore()
})
afterAll(async () => {
  await env.cleanup()
})

describe('launch seed (emulator)', () => {
  it('writes settings, categories, services, packages and offers once', async () => {
    const r = launchSeed()
    expect(r.status, `${r.stdout}\n${r.stderr}`).toBe(0)
    expect(r.stdout).toMatch(/Wrote demo-parlour/)
    await asAdmin(async (db) => {
      expect((await db.doc('settings/parlour').get()).data()).toEqual(launch.settings)
      expect(await ids(db, 'categories')).toEqual(launch.categories.map((c) => c.id).sort())
      expect(await ids(db, 'services')).toEqual(launch.services.map((s) => s.id).sort())
      expect(await ids(db, 'packages')).toEqual(launch.packages.map((p) => p.id).sort())
      const { id, ...s1 } = launch.services[0]
      expect((await db.doc(`services/${id}`).get()).data()).toEqual(s1)
      const offers = (await db.collection('offers').get()).docs
      expect(offers.map((o) => o.get('title') as unknown)).toEqual(launch.offers.map((o) => o.title))
      expect((offers[0].get('endsAt') as { toMillis(): number }).toMillis()).toBeGreaterThan(Date.now())
    })
  })

  it('writes only what the owner’s own screens could write: the rules accept every document from the owner', async () => {
    expect(launchSeed().status).toBe(0)
    await asAdmin((db) => db.doc('users/owner').set({ role: 'owner', email: 'owner@parlour.test' }))
    const docs = await asAdmin(async (db) => {
      const all: [string, Record<string, unknown>][] = []
      for (const c of ['settings', 'categories', 'services', 'packages', 'offers'])
        for (const d of (await db.collection(c).get()).docs) all.push([`${c}/${d.id}`, d.data()])
      return all
    })
    expect(docs.length).toBe(
      1 + launch.categories.length + launch.services.length + launch.packages.length + 1,
    )
    await asAdmin(async (db) => {
      for (const [p] of docs) await db.doc(p).delete()
    })
    const owner = env.authenticatedContext('owner').firestore()
    // Categories first: a service's category must exist when it is created.
    for (const [p, data] of docs.sort(
      ([a], [b]) => Number(b.startsWith('categ')) - Number(a.startsWith('categ')),
    ))
      await assertSucceeds(owner.doc(p).set(data))
  })

  it('refuses to touch existing data without --force, and changes nothing', async () => {
    await asAdmin((db) => db.doc('services/her-own').set({ name: 'Her own service' }))
    const r = launchSeed()
    expect(r.status).toBe(1)
    expect(r.stderr).toMatch(/already has data/)
    expect(r.stderr).toMatch(/services/)
    expect(r.stderr).toMatch(/--force/)
    await asAdmin(async (db) => {
      expect(await ids(db, 'services')).toEqual(['her-own'])
      expect((await db.doc('settings/parlour').get()).exists).toBe(false)
      expect(await ids(db, 'categories')).toEqual([])
    })
  })

  it('refuses a second run, so a launch is written once', async () => {
    expect(launchSeed().status).toBe(0)
    await asAdmin((db) => db.doc('services/s1').update({ price: 75 }))
    const again = launchSeed()
    expect(again.status).toBe(1)
    expect(again.stderr).toMatch(/settings\/parlour/)
    await asAdmin(async (db) => {
      expect((await db.doc('services/s1').get()).get('price')).toBe(75)
    })
  })

  it('--force replaces its own documents and keeps the owner’s others', async () => {
    expect(launchSeed().status).toBe(0)
    await asAdmin(async (db) => {
      await db.doc('services/s1').update({ price: 75 })
      await db.doc('services/her-own').set({ name: 'Her own service' })
    })
    const r = launchSeed('--force')
    expect(r.status, r.stderr).toBe(0)
    await asAdmin(async (db) => {
      expect((await db.doc('services/s1').get()).get('price')).toBe(launch.services[0].price)
      expect((await db.doc('services/her-own').get()).get('name')).toBe('Her own service')
    })
  })
})

describe('access token from the Firebase CLI', () => {
  it('uses only the CLI’s own login and stops, asking for `firebase login`, when there is none', () => {
    // An empty home for the CLI and Google's libraries: the person's own login is never read here.
    const home = mkdtempSync(path.join(tmpdir(), 'launch-token-'))
    try {
      const unset = ['GOOGLE_APPLICATION_CREDENTIALS', 'FIREBASE_TOKEN', 'FIRESTORE_EMULATOR_HOST']
      const env: NodeJS.ProcessEnv = {
        ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !unset.includes(k))),
        XDG_CONFIG_HOME: home,
        APPDATA: home,
        HOME: home,
        USERPROFILE: home,
        CLOUDSDK_CONFIG: home,
        METADATA_SERVER_DETECTION: 'none',
        // npm's own cache stays where it was (on Linux it lives under HOME), so npx needs no new download.
        ...(process.platform === 'win32'
          ? {}
          : { npm_config_cache: process.env.npm_config_cache ?? path.join(homedir(), '.npm') }),
      }
      const r = spawnSync(
        process.execPath,
        ['scripts/launch-seed.mjs', '--token-check', '--project', 'my-parlour'],
        {
          cwd: WEB,
          encoding: 'utf8',
          env,
          timeout: 240_000,
        },
      )
      expect(r.status, `${r.stdout}\n${r.stderr}`).toBe(1)
      // The helper's own words: it found the pinned CLI, loaded its sign-in code and found no login.
      expect(r.stderr).toMatch(/launch-token: not signed in to the Firebase CLI/)
      expect(r.stderr).toMatch(/firebase login/)
      expect(r.stdout).not.toMatch(/ya29\./)
    } finally {
      rmSync(home, { recursive: true, force: true })
    }
  }, 300_000)
})
