// The booking store's watchParlour, with Firestore mocked: a missing settings document is passed on as null (not as
// default values), with whether the answer came from the phone's cache, so her status page can tell an empty cache
// from a parlour that has set nothing (CX-013).
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AnswerMeta } from '../firebase/serverAnswer'
import type { ParlourContact } from './bookingStore'

type Listener = { next: (snap: unknown) => void; error: () => void; options: unknown }
const listeners = new Map<string, Listener>()

vi.mock('../firebase', () => ({ getFirebase: () => ({ db: {} }) }))
vi.mock('firebase/firestore', () => ({
  doc: (_db: unknown, col: string, id: string) => ({ path: `${col}/${id}` }),
  onSnapshot: (ref: { path: string }, ...args: unknown[]) => {
    const options = typeof args[0] === 'function' ? undefined : args[0]
    const [next, error] = (options === undefined ? args : args.slice(1)) as [(s: unknown) => void, () => void]
    listeners.set(ref.path, { next, error, options })
    return () => undefined
  },
}))

const { firebaseBookingStore } = await import('./firebaseBookingStore')

const settings = (data: Record<string, unknown> | undefined, fromCache: boolean) => {
  listeners.get('settings/parlour')?.next({
    exists: () => data !== undefined,
    get: (f: string) => data?.[f],
    metadata: { fromCache },
  })
}

function watch() {
  const seen: [ParlourContact | null, AnswerMeta | undefined][] = []
  const failed = vi.fn()
  firebaseBookingStore().watchParlour((p, meta) => seen.push([p, meta]), failed)
  return { seen, failed }
}

beforeEach(() => {
  listeners.clear()
})

describe('firebaseBookingStore.watchParlour', () => {
  it('listens with metadata changes, so the server confirming a cached answer still arrives', () => {
    watch()
    expect(listeners.get('settings/parlour')?.options).toEqual({ includeMetadataChanges: true })
  })

  it('no settings document in the cache is null from the cache, not the default cut-off and number', () => {
    const { seen } = watch()
    settings(undefined, true)
    expect(seen).toEqual([[null, { fromCache: true }]])
  })

  it('no settings document on the server is null from the server', () => {
    const { seen } = watch()
    settings(undefined, false)
    expect(seen).toEqual([[null, { fromCache: false }]])
  })

  it('a settings document gives the cut-off, number and name, and says where the answer came from', () => {
    const { seen } = watch()
    settings({ rules: { cancelCutoffHours: 6 }, whatsapp: '+91 90000 00000', name: ' Parlour ' }, true)
    settings({ rules: { cancelCutoffHours: 99 }, whatsapp: 7, name: 'Parlour' }, false)
    expect(seen).toEqual([
      [{ cancelCutoffHours: 6, phone: '+91 90000 00000', name: 'Parlour' }, { fromCache: true }],
      // An out-of-range cut-off from a real document falls back to the rule's default (SET-011).
      [{ cancelCutoffHours: 3, phone: '', name: 'Parlour' }, { fromCache: false }],
    ])
  })

  it('a failed read is passed on as an error', () => {
    const { failed } = watch()
    listeners.get('settings/parlour')?.error()
    expect(failed).toHaveBeenCalledOnce()
  })
})
