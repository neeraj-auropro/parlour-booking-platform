// @vitest-environment node
// Go-live review P4: the booking-rule defaults live in one place (src/booking/defaults.ts). The Firestore rules
// cannot import it, so this reads firestore.rules and checks every default written there against it: a changed
// default that is not changed in the rules too fails here. Also the 60-day window limit (C-089) and the slot steps.
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { DEFAULT_CAPACITY, DEFAULT_RULES } from '../../src/booking/defaults'
import { MAX_WINDOW_DAYS } from '../../src/booking/slots'
import { SLOT_STEPS } from '../../src/booking/defaults'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const RULES = readFileSync(path.join(ROOT, 'firestore.rules'), 'utf8')
const DEFAULTS: Record<string, number> = { ...DEFAULT_RULES, capacity: DEFAULT_CAPACITY }
const KEYS = Object.keys(DEFAULTS)

/** Every default the rules write for `key`: `.get('key', N)`, `ruleOr(r, 'key', lo, hi, N)`, `.get('key', N) : N`. */
function defaultsIn(key: string): number[] {
  const found: number[] = []
  for (const m of RULES.matchAll(new RegExp(`\\.get\\('${key}',\\s*(\\d+)\\)(?:\\s*:\\s*(\\d+))?`, 'g'))) {
    // The second number, after a ternary, is captured only when there is one.
    found.push(...m.slice(1).filter(Boolean).map(Number))
  }
  for (const m of RULES.matchAll(
    new RegExp(`ruleOr\\(\\w+,\\s*'${key}',\\s*\\d+,\\s*\\d+,\\s*(\\d+)\\)`, 'g'),
  )) {
    found.push(Number(m[1]))
  }
  // slotStep(): its ternaries end in the default step (`… ? s : 15`), not always after a .get() (review).
  if (key === 'slotStepMinutes') {
    const body = /function slotStep\(\) \{([\s\S]*?)\n {4}\}/.exec(RULES)?.[1] ?? ''
    expect(body).toContain('slotSteps()')
    for (const m of body.matchAll(/\?[^?:;]*:\s*(\d+)\s*;/g)) found.push(Number(m[1]))
  }
  return found
}

describe('booking-rule defaults agree (go-live P4)', () => {
  it.each(KEYS)('every default for %s in firestore.rules equals src/booking/defaults.ts', (key) => {
    const found = defaultsIn(key)
    // Each default is written in the rules at least once; a parse that finds nothing must not pass.
    expect(found.length).toBeGreaterThan(0)
    expect(found).toEqual(found.map(() => DEFAULTS[key]))
  })

  it('the rules read fields with single quotes only, so no default is skipped by the patterns above', () => {
    expect(RULES).not.toMatch(/\.get\(\s*"/)
    expect(RULES).not.toMatch(/ruleOr\([^)]*"/)
  })

  it('every other number default in the rules is 0 (counts and times), so no setting is missed here', () => {
    const others = [...RULES.matchAll(/\.get\('(\w+)',\s*(\d+)\)/g)].filter((m) => !KEYS.includes(m[1]))
    expect(others.map((m) => `${m[1]}=${m[2]}`)).toEqual(others.map((m) => `${m[1]}=0`))
  })

  it('the window limit in the rules is MAX_WINDOW_DAYS (C-089): saving and requesting', () => {
    const n = String(MAX_WINDOW_DAYS)
    expect(RULES).toMatch(new RegExp(`wholeIn\\(\\s*r,\\s*'windowDays',\\s*1,\\s*${n}\\s*\\)`))
    expect(RULES).toMatch(new RegExp(`duration\\.value\\(\\s*${n}\\s*\\*\\s*24,\\s*'h'\\s*\\)`))
    expect(DEFAULT_RULES.windowDays).toBeLessThanOrEqual(MAX_WINDOW_DAYS)
  })

  it('the slot steps in the rules are the ones the owner can choose', () => {
    const steps = /function slotSteps\(\) \{\s*return \[([\d,\s]+)\];/.exec(RULES)?.[1]
    expect(steps?.split(',').map(Number)).toEqual([...SLOT_STEPS])
    expect(SLOT_STEPS).toContain(DEFAULT_RULES.slotStepMinutes)
  })
})
