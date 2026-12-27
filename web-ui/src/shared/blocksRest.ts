// Blocked dates (SET-008) over Firestore REST, without the Firebase SDK: the home page's open-now badge (CX-003) and
// the Worker's morning summary (NTF-006) read them the same way.
import type { Block } from '../booking/blocks'
import { fromRest } from './restValues'

const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '')

/** A blocks/{id} document from the REST list (SET-008 shape); anything unreadable becomes an empty string. */
export function readBlock(doc: { name?: unknown; fields?: Record<string, unknown> }): Block {
  const f = fromRest(doc.fields ?? {})
  const opt = (v: unknown) => (typeof v === 'string' ? v : null)
  return {
    id: typeof doc.name === 'string' ? (doc.name.split('/').pop() ?? '') : '',
    from: text(f.from),
    to: text(f.to),
    start: opt(f.start),
    end: opt(f.end),
    reason: text(f.reason),
  }
}

/**
 * The blocks that end today or later (CX-003): past blocks are never deleted, so listing them all would cost one
 * Firestore read each on every home visit. index.html sends the same query (keep the two in step).
 */
export function blocksQuery(today: string) {
  return {
    structuredQuery: {
      from: [{ collectionId: 'blocks' }],
      where: {
        fieldFilter: {
          field: { fieldPath: 'to' },
          op: 'GREATER_THAN_OR_EQUAL',
          value: { stringValue: today },
        },
      },
    },
  }
}
