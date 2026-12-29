// Audit 29 Dec, finding 7 (Spark's 50,000 reads a day): past blocks are never deleted, so a screen that lists the
// whole `blocks` collection pays one read per block ever made, every time. The booking screens read only the blocks
// that end on the day they need or later — the same filter as the home page's REST query (shared/blocksRest.ts).
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'src')
const source = (file: string) => readFileSync(path.join(SRC, file), 'utf8')

describe('blocks reads', () => {
  it.each([
    'booking/firebaseSlotStore.ts',
    'booking/firebaseBookingStore.ts',
    'owner/requests/firebaseRequestStore.ts',
  ])('%s never lists the whole blocks collection', (file) => {
    const s = source(file)
    expect(s).not.toContain("collection(db, 'blocks')")
    expect(s).toContain('upcomingBlocks(db, ')
  })
})
