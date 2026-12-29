import { collection, query, where, type Firestore } from 'firebase/firestore'

/**
 * The blocked dates that end on `from` (YYYY-MM-DD, parlour time) or later. Past blocks are never deleted, so listing
 * the whole collection would cost one read per block ever made on every visit (audit 29 Dec, finding 7). The same
 * filter as the home page's REST query (shared/blocksRest.ts); a single-field range, so it needs no extra index.
 */
export function upcomingBlocks(db: Firestore, from: string) {
  return query(collection(db, 'blocks'), where('to', '>=', from))
}
