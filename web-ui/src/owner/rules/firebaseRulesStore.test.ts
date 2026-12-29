// The Firebase rules store's wiring, with Firestore mocked (audit 2026-12-29, findings 1 and 12): whether the
// answer came from the phone's cache is passed on, a missing settings/parlour is reported, saving writes only the
// rules that changed, and a stored window longer than customers are offered reads as that limit.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AnswerMeta } from '../../firebase/serverAnswer'
import type { RulesData } from './rulesStore'

type Listener = { next: (snap: unknown) => void; options: unknown }
const listeners = new Map<string, Listener>()
const writes: unknown[][] = []

vi.mock('../../firebase', () => ({ getFirebase: () => ({ db: {} }) }))
vi.mock('firebase/firestore', () => ({
  collection: (_db: unknown, path: string) => ({ path }),
  orderBy: () => ({}),
  query: (c: { path: string }) => c,
  doc: (_db: unknown, col: string, id: string) => ({ path: `${col}/${id}` }),
  setDoc: (...args: unknown[]) => {
    writes.push(args)
    return Promise.resolve()
  },
  onSnapshot: (ref: { path: string }, ...args: unknown[]) => {
    const options = typeof args[0] === 'function' ? undefined : args[0]
    const [next] = (options === undefined ? args : args.slice(1)) as [(s: unknown) => void]
    listeners.set(ref.path, { next, options })
    return () => undefined
  },
}))

const { firebaseRulesStore } = await import('./firebaseRulesStore')

const parlour = (data: Record<string, unknown> | undefined, fromCache: boolean) => {
  listeners.get('settings/parlour')?.next({
    exists: () => data !== undefined,
    get: (f: string) => data?.[f],
    metadata: { fromCache },
  })
}
const services = (fromCache: boolean) => {
  listeners.get('services')?.next({ docs: [], metadata: { fromCache } })
}
const RULES = {
  windowDays: 30,
  minNoticeHours: 6,
  slotStepMinutes: 30,
  requestExpiryHours: 8,
  cancelCutoffHours: 12,
}

beforeEach(() => {
  listeners.clear()
  writes.length = 0
})

describe('firebaseRulesStore', () => {
  it('audit 1: listens with metadata and says when any part of the answer came from the phone cache', () => {
    const seen: [RulesData, AnswerMeta | undefined][] = []
    firebaseRulesStore().watch(
      (d, meta) => seen.push([d, meta]),
      () => undefined,
    )
    expect(listeners.get('settings/parlour')?.options).toEqual({ includeMetadataChanges: true })
    expect(listeners.get('services')?.options).toEqual({ includeMetadataChanges: true })
    services(false)
    parlour(undefined, true) // nothing kept on this phone: only the parlour part is from the cache
    expect(seen.at(-1)?.[0].saved).toBe(false)
    expect(seen.at(-1)?.[1]).toEqual({ fromCache: true })
    // The document can exist on this phone only through an unsent hours change: still no saved rules (review).
    parlour({ hours: {} }, true)
    expect(seen.at(-1)?.[0].saved).toBe(false)
    services(true)
    parlour({ rules: RULES, capacity: 2 }, false)
    expect(seen.at(-1)?.[1]).toEqual({ fromCache: true }) // services still from the cache
    services(false)
    expect(seen.at(-1)?.[0]).toMatchObject({ rules: RULES, capacity: 2, saved: true })
    expect(seen.at(-1)?.[1]).toEqual({ fromCache: false })
  })

  it('audit 1: saving writes only the rules that changed, never the others', async () => {
    await firebaseRulesStore().save({ minNoticeHours: 5 })
    expect(writes).toEqual([
      [
        { path: 'settings/parlour' },
        { rules: { minNoticeHours: 5 } },
        { mergeFields: ['rules.minNoticeHours'] },
      ],
    ])
  })

  it('audit 12: a stored window longer than 60 days reads as 60, the most customers are offered', () => {
    const seen: RulesData[] = []
    firebaseRulesStore().watch(
      (d) => seen.push(d),
      () => undefined,
    )
    parlour({ rules: { ...RULES, windowDays: 90 } }, false)
    services(false)
    expect(seen.at(-1)?.rules.windowDays).toBe(60)
  })
})
