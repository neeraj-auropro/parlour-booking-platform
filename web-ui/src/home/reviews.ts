// CX-008: the approved reviews the home page shows (C-085). Read over REST with the rest of the home page, so the
// Firebase SDK is never loaded for it.
import { fromRest } from '../shared/restValues'

/** One approved review as customers see it. */
export interface HomeReview {
  /** The booking id (one review per visit). */
  id: string
  /** The first name the owner showed it with; "A customer" for one approved before CX-008. */
  firstName: string
  /** 1–5 stars. */
  rating: number
  /** May be '' (stars only). */
  comment: string
}

/** The most the home page shows, and how many it reads (a little more, so broken ones don't leave it short). */
export const SHOWN_REVIEWS = 10
const READ_REVIEWS = 20
/** The longest first name the owner may publish (the rules say the same). */
export const FIRST_NAME_MAX = 30

/**
 * The approved reviews, the only ones the rules let anyone list (CX-007, V-1). They are read newest-approved first,
 * so the newest are never left out once there are more than READ_REVIEWS (index: firestore.indexes.json).
 */
export function reviewsQuery() {
  return {
    structuredQuery: {
      from: [{ collectionId: 'reviews' }],
      where: {
        fieldFilter: { field: { fieldPath: 'approved' }, op: 'EQUAL', value: { booleanValue: true } },
      },
      orderBy: [{ field: { fieldPath: 'decidedAt' }, direction: 'DESCENDING' }],
      limit: READ_REVIEWS,
    },
  }
}

/**
 * A reviews/{id} document from the REST list. One that is not approved (V-1) or has no valid rating is skipped,
 * never shown. `decidedAt` (ISO) orders them.
 */
export function readReview(doc: {
  name?: unknown
  fields?: Record<string, unknown>
}): (HomeReview & { decidedAt: string })[] {
  const f = doc.fields ?? {}
  const v = fromRest(f)
  const rating = v.rating
  if (
    v.approved !== true ||
    typeof rating !== 'number' ||
    !Number.isInteger(rating) ||
    rating < 1 ||
    rating > 5
  )
    return []
  const id = typeof doc.name === 'string' ? (doc.name.split('/').pop() ?? '') : ''
  const decided = (f.decidedAt as { timestampValue?: unknown } | undefined)?.timestampValue
  const firstName = typeof v.firstName === 'string' ? v.firstName.trim() : ''
  return [
    {
      id,
      firstName, // '' when she gave none: the screen shows home.reviews.anonymous (LNG-002)
      rating,
      comment: typeof v.comment === 'string' ? v.comment.trim() : '',
      decidedAt: typeof decided === 'string' ? decided : '',
    },
  ]
}

/** Newest approval first, at most SHOWN_REVIEWS. */
export function newestReviews(list: readonly (HomeReview & { decidedAt?: string })[]): HomeReview[] {
  return [...list]
    .sort((a, b) => (b.decidedAt ?? '').localeCompare(a.decidedAt ?? ''))
    .slice(0, SHOWN_REVIEWS)
    .map(({ id, firstName, rating, comment }) => ({ id, firstName, rating, comment }))
}

const TITLES = new Set(['dr', 'mrs', 'mr', 'ms', 'miss', 'smt', 'sri', 'kum'])

/**
 * The name a review is shown with (C-085): the first word of her name that is not an initial or a title ("K.
 * Lakshmi", "Dr Meena", as names are often written here), at most FIRST_NAME_MAX characters; '' if there is none.
 */
export function firstNameOf(name: string): string {
  const words = name.split(/[\s.]+/).filter(Boolean)
  const first = words.find((w) => w.length > 1 && !TITLES.has(w.toLowerCase())) ?? ''
  return first.slice(0, FIRST_NAME_MAX)
}
