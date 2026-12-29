// Audit 29 Dec, finding 7: the booking screens' blocks query (see tests/unit/blocks-reads.test.ts).
import { describe, expect, it, vi } from 'vitest'
import { upcomingBlocks } from './upcomingBlocks'

vi.mock('firebase/firestore', () => ({
  collection: (_db: unknown, name: string) => ({ name }),
  where: (field: string, op: string, value: unknown) => ({ field, op, value }),
  query: (c: { name: string }, ...filters: unknown[]) => ({ collection: c.name, filters }),
}))

describe('upcomingBlocks', () => {
  it('asks only for blocks ending on that day or later (past blocks are never read)', () => {
    expect(upcomingBlocks({} as never, '2026-12-30')).toEqual({
      collection: 'blocks',
      filters: [{ field: 'to', op: '>=', value: '2026-12-30' }],
    })
  })
})
