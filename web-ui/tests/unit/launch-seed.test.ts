// @vitest-environment node
// Go-live P1: the launch seed's guards, its check of the launch data and the Firestore writes it builds.
// Nothing here touches a network: the runs below all stop before the first request.
// What it writes into the emulator is in tests/rules/launch-seed.test.ts.
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import * as launch from '../../scripts/launch-data.mjs'
import * as sample from '../../scripts/sample-data.mjs'
import { checkLaunchData, parseArgs, targetRefusal, toWrites } from '../../scripts/launch-seed.mjs'

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const NOW = new Date('2027-01-10T06:30:00Z') // noon in the parlour (+05:30)
const ROOT = 'projects/p/databases/(default)/documents'

const data = () =>
  structuredClone({ ...launch, offers: [{ id: 'o1', title: 'Offer', lastDay: '2027-01-15' }] })

function run(...args: string[]) {
  const env = { ...process.env }
  delete env.FIRESTORE_EMULATOR_HOST
  return spawnSync(process.execPath, ['scripts/launch-seed.mjs', ...args], {
    cwd: WEB,
    encoding: 'utf8',
    env,
  })
}

describe('arguments', () => {
  it('needs a project and knows only its own flags', () => {
    expect(parseArgs(['--project', 'my-parlour'])).toEqual({
      project: 'my-parlour',
      emulator: false,
      force: false,
      dryRun: false,
      tokenCheck: false,
      data: undefined,
    })
    expect(
      parseArgs(['--project', 'demo-x', '--emulator', '--force', '--dry-run', '--data', 'f.mjs']),
    ).toEqual({
      project: 'demo-x',
      emulator: true,
      force: true,
      dryRun: true,
      tokenCheck: false,
      data: 'f.mjs',
    })
    expect(() => parseArgs([])).toThrow(/--project/)
    expect(() => parseArgs(['--project'])).toThrow(/--project/)
    expect(() => parseArgs(['--project', 'p', '--yes'])).toThrow(/--yes/)
  })
})

describe('target guard', () => {
  it('refuses a demo- project unless --emulator, and the emulator for anything but demo-', () => {
    expect(targetRefusal({ project: 'demo-parlour', emulator: false, ready: true })).toMatch(/--emulator/)
    expect(targetRefusal({ project: 'my-parlour', emulator: true, ready: true })).toMatch(/demo-/)
    expect(targetRefusal({ project: 'demo-parlour', emulator: true, ready: false })).toBeUndefined()
  })
  it('refuses a real project while the launch data still holds placeholders', () => {
    expect(targetRefusal({ project: 'my-parlour', emulator: false, ready: false })).toMatch(/placeholder/i)
    expect(targetRefusal({ project: 'my-parlour', emulator: false, ready: true })).toBeUndefined()
  })
  it('refuses a project ID Firebase would never give', () => {
    for (const project of ['', 'My-Parlour', 'ab', 'x/../y', 'parlour-', 'a'.repeat(31)])
      expect(targetRefusal({ project, emulator: false, ready: true }), project).toMatch(/project ID/)
  })
})

describe('the launch data', () => {
  it('is still marked as placeholders, copied from the sample data', () => {
    expect(launch.READY).toBe(false)
    expect(launch.settings).toEqual(sample.settings)
    expect(launch.categories).toEqual(sample.categories)
    expect(launch.services).toEqual(sample.services)
    expect(launch.packages).toEqual(sample.packages)
    expect(launch.offers.map((o) => o.title)).toEqual(sample.offers.map((o) => o.title))
  })
  it('names the parlour as branding.json does (one name for the app and its data)', () => {
    const branding = JSON.parse(readFileSync(path.join(WEB, 'branding.json'), 'utf8')) as { name: string }
    expect(launch.settings.name).toBe(branding.name)
  })
  it('passes every check the security rules make on the owner’s own screens', () => {
    expect(checkLaunchData(launch, new Date())).toEqual([])
  })
})

describe('checks', () => {
  const problems = (change: (d: ReturnType<typeof data>) => void) => {
    const d = data()
    change(d)
    return checkLaunchData(d, NOW)
  }
  it('catches each broken value with a message saying where', () => {
    const cases: [string, (d: ReturnType<typeof data>) => void, RegExp][] = [
      ['name', (d) => (d.settings.name = ''), /settings\.name/],
      ['whatsapp', (d) => (d.settings.whatsapp = '12345'), /settings\.whatsapp/],
      [
        'hours',
        (d) => ((d.settings.hours as Record<string, unknown>).mon = { open: '20:00', close: '10:00' }),
        /hours\.mon/,
      ],
      ['day missing', (d) => delete (d.settings.hours as Record<string, unknown>).sun, /hours\.sun/],
      ['day undefined', (d) => ((d.settings.hours as Record<string, unknown>).sun = undefined), /hours\.sun/],
      ['breaks', (d) => (d.settings.breaks = [{ start: '14:30', end: '13:30' }]), /breaks/],
      ['window', (d) => ((d.settings.rules as Record<string, unknown>).windowDays = 61), /windowDays/],
      [
        'step',
        (d) => ((d.settings.rules as Record<string, unknown>).slotStepMinutes = 25),
        /slotStepMinutes/,
      ],
      ['capacity', (d) => (d.settings.capacity = 0), /capacity/],
      ['category name', (d) => (d.categories[0].name = 'x'.repeat(41)), /categories\[0\]\.name/],
      ['category id', (d) => (d.categories[4].id = 'a/b'), /categories\[4\]\.id/],
      ['duplicate id', (d) => (d.packages[1].id = d.packages[0].id), /duplicate/],
      ['service category', (d) => (d.services[0].categoryId = 'nope'), /services\[0\]\.categoryId/],
      ['service minutes step', (d) => (d.services[0].minutes = 20), /services\[0\]\.minutes/],
      ['service price', (d) => (d.services[0].price = 1.5), /services\[0\]\.price/],
      ['description', (d) => (d.services[0].description = 'x'.repeat(121)), /services\[0\]\.description/],
      ['package service', (d) => (d.packages[0].serviceIds = ['s1', 'nope']), /packages\[0\]\.serviceIds/],
      ['package size', (d) => (d.packages[0].serviceIds = ['s1']), /packages\[0\]\.serviceIds/],
      ['offer title', (d) => (d.offers[0].title = ''), /offers\[0\]\.title/],
      ['offer over', (d) => (d.offers[0].lastDay = '2027-01-09'), /offers\[0\]\.lastDay/],
      ['offer date', (d) => (d.offers[0].lastDay = '15/01/2027'), /offers\[0\]\.lastDay/],
      [
        'unknown key',
        (d) => ((d.services[0] as Record<string, unknown>).colour = 'red'),
        /services\[0\].*colour/,
      ],
    ]
    expect(problems(() => undefined)).toEqual([])
    for (const [what, change, message] of cases) {
      const found = problems(change)
      expect(found.length, what).toBe(1)
      expect(found[0], what).toMatch(message)
    }
  })
  it('lets an offer run through today', () => {
    expect(problems((d) => (d.offers[0].lastDay = '2027-01-10'))).toEqual([])
  })
})

describe('writes', () => {
  it('writes every document once, in Firestore’s value format, never over an existing one', () => {
    const writes = toWrites(data(), ROOT, { force: false })
    const names = writes.map((w) => w.update.name.slice(ROOT.length + 1))
    expect(names).toEqual([
      'settings/parlour',
      ...launch.categories.map((c) => `categories/${c.id}`),
      ...launch.services.map((s) => `services/${s.id}`),
      ...launch.packages.map((p) => `packages/${p.id}`),
      'offers/o1',
    ])
    for (const w of writes) expect(w.currentDocument).toEqual({ exists: false })
    const service = writes.find((w) => w.update.name.endsWith('/services/s1'))?.update.fields
    expect(service).toEqual({
      categoryId: { stringValue: 'threading' },
      name: { stringValue: 'Eyebrow threading' },
      minutes: { integerValue: '15' },
      price: { integerValue: '60' },
      order: { integerValue: '1' },
      description: { stringValue: 'Clean, defined brows shaped to suit your face.' },
      visible: { booleanValue: true },
    })
    const settings = writes[0].update.fields
    expect(settings.hours.mapValue?.fields?.tue).toEqual({ nullValue: null })
    expect(settings.breaks.arrayValue?.values?.[0].mapValue?.fields?.start).toEqual({ stringValue: '13:30' })
    expect(settings.id).toBeUndefined()
    // The offer runs to the end of its last day in parlour time: midnight +05:30 after 15 Jan.
    expect(writes.at(-1)?.update.fields).toEqual({
      title: { stringValue: 'Offer' },
      endsAt: { timestampValue: '2027-01-15T18:30:00.000Z' },
    })
  })
  it('with --force replaces its own documents and keeps every other one', () => {
    for (const w of toWrites(data(), ROOT, { force: true })) expect(w.currentDocument).toBeUndefined()
  })
})

describe('the script', () => {
  it('refuses before any request: a demo project without --emulator, a real one while placeholders remain', () => {
    const demo = run('--project', 'demo-parlour')
    expect(demo.status).toBe(1)
    expect(demo.stderr).toMatch(/--emulator/)
    const real = run('--project', 'my-parlour')
    expect(real.status).toBe(1)
    expect(real.stderr).toMatch(/placeholder/i)
    const emulator = run('--project', 'my-parlour', '--emulator')
    expect(emulator.status).toBe(1)
    expect(emulator.stderr).toMatch(/demo-/)
  })
  it('refuses the emulator when none is running', () => {
    const r = run('--project', 'demo-parlour', '--emulator')
    expect(r.status).toBe(1)
    expect(r.stderr).toMatch(/FIRESTORE_EMULATOR_HOST/)
  })
  it('--dry-run checks the data and lists what it would write, without a request or a sign-in', () => {
    const r = run('--project', 'my-parlour', '--dry-run')
    expect(r.status, r.stderr).toBe(0)
    expect(r.stdout).toMatch(/Dry run/)
    expect(r.stdout).toMatch(/settings\/parlour/)
    expect(r.stdout).toMatch(new RegExp(`${String(launch.services.length)} services`))
  })
  it('stops on broken data and says what is wrong', () => {
    const r = run(
      '--project',
      'demo-parlour',
      '--emulator',
      '--dry-run',
      '--data',
      'tests/unit/fixtures/launch-broken.mjs',
    )
    expect(r.status).toBe(1)
    expect(r.stderr).toMatch(/services\[0\]\.minutes/)
  })
})
