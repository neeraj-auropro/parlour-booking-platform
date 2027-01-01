// CX-008: approved reviews on the home page with first name, rating and comment; unapproved ones never (C-085).
import { cleanup, render, screen, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { routes } from '../app/routes'
import { axeViolations } from '../test/axe'
import { restHomeStore } from './homeData'
import { HomeStoreContext, type ParlourHome } from './homeStore'
import { firstNameOf, newestReviews, readReview, reviewsQuery, type HomeReview } from './reviews'

const HOME: ParlourHome = {
  name: 'Rose Parlour',
  tagline: 'Beauty care, by appointment',
  area: 'Sample Area, Hyderabad',
  phone: '',
  hours: { mon: null, tue: null, wed: null, thu: null, fri: null, sat: null, sun: null },
  breaks: [],
  blocks: [],
  offers: [],
  reviews: [],
}
const PRIYA: HomeReview = {
  id: 'r1',
  firstName: 'Priya',
  rating: 5,
  comment: 'Gentle threading and always on time.',
}
const SNEHA: HomeReview = { id: 'r2', firstName: 'Sneha', rating: 4, comment: '' }

function setup(home: ParlourHome) {
  const router = createMemoryRouter(routes, { initialEntries: ['/'] })
  render(
    <HomeStoreContext.Provider value={{ load: () => Promise.resolve(home), now: () => new Date() }}>
      <RouterProvider router={router} />
    </HomeStoreContext.Provider>,
  )
  return router
}

const doc = (id: string, fields: Record<string, unknown>) => ({
  name: `projects/p/databases/(default)/documents/reviews/${id}`,
  fields,
})
const approvedDoc = (id: string, extra: Record<string, unknown> = {}) =>
  doc(id, {
    approved: { booleanValue: true },
    rating: { integerValue: '5' },
    comment: { stringValue: 'Lovely.' },
    firstName: { stringValue: 'Priya' },
    decidedAt: { timestampValue: '2026-12-20T10:00:00Z' },
    ...extra,
  })

describe('reviews carousel', () => {
  it('AC-1: approved reviews show on the home page with first name, rating and comment, beside a Gallery link', async () => {
    setup({ ...HOME, reviews: [PRIYA, SNEHA] })
    const section = await screen.findByRole('region', { name: 'What customers say' })
    const cards = within(section).getAllByRole('listitem')
    expect(cards).toHaveLength(2)
    expect(within(cards[0]).getByRole('img', { name: '5 out of 5 stars' })).toBeInTheDocument()
    expect(within(cards[0]).getByText('Gentle threading and always on time.')).toBeInTheDocument()
    expect(within(cards[0]).getByText('— Priya')).toBeInTheDocument()
    // Stars only: no empty paragraph, still the name.
    expect(within(cards[1]).getByRole('img', { name: '4 out of 5 stars' })).toBeInTheDocument()
    expect(within(cards[1]).getByText('— Sneha')).toBeInTheDocument()
    // C-056: the Gallery link sits with "What customers say", as in the prototype.
    expect(within(section).getByRole('link', { name: 'Gallery' })).toHaveAttribute('href', '/gallery')
    // The row scrolls sideways, so a keyboard can reach it.
    expect(within(section).getByRole('list', { name: 'Reviews' })).toHaveAttribute('tabindex', '0')
    expect(await axeViolations(document.body, { page: true })).toEqual([])
    cleanup()
  })

  it('AC-1: with no reviews (or a failed read) there is no reviews section, but the Gallery is still linked', async () => {
    for (const reviews of [[], null]) {
      setup({ ...HOME, reviews })
      expect(await screen.findByRole('link', { name: 'See our work in the Gallery' })).toHaveAttribute(
        'href',
        '/gallery',
      )
      expect(screen.queryByRole('region', { name: 'What customers say' })).not.toBeInTheDocument()
      cleanup()
    }
  })

  it('AC-1: reads the approved reviews in one query; first name, rating and comment from the REST shape', () => {
    expect(reviewsQuery()).toEqual({
      structuredQuery: {
        from: [{ collectionId: 'reviews' }],
        where: {
          fieldFilter: { field: { fieldPath: 'approved' }, op: 'EQUAL', value: { booleanValue: true } },
        },
        orderBy: [{ field: { fieldPath: 'decidedAt' }, direction: 'DESCENDING' }],
        limit: 20,
      },
    })
    expect(readReview(approvedDoc('r1'))).toEqual([
      { id: 'r1', firstName: 'Priya', rating: 5, comment: 'Lovely.', decidedAt: '2026-12-20T10:00:00Z' },
    ])
    // Approved before CX-008 (no first name): '' here, shown as "A customer" in her language; no comment: stars only.
    expect(readReview(approvedDoc('r2', { firstName: undefined, comment: undefined }))).toEqual([
      { id: 'r2', firstName: '', rating: 5, comment: '', decidedAt: '2026-12-20T10:00:00Z' },
    ])
    // A broken rating is skipped, never shown as 0 or 7 stars.
    expect(readReview(approvedDoc('r3', { rating: { integerValue: '7' } }))).toEqual([])
    expect(readReview(approvedDoc('r4', { rating: { stringValue: 'five' } }))).toEqual([])
  })

  it('AC-1: newest approval first, at most 10', () => {
    const at = (i: number) => ({
      ...PRIYA,
      id: `r${String(i)}`,
      decidedAt: `2026-12-${String(10 + i)}T10:00:00Z`,
    })
    const list = Array.from({ length: 12 }, (_, i) => at(i))
    const shown = newestReviews(list)
    expect(shown.map((r) => r.id)).toEqual(['r11', 'r10', 'r9', 'r8', 'r7', 'r6', 'r5', 'r4', 'r3', 'r2'])
    expect(shown[0]).not.toHaveProperty('decidedAt')
  })

  it('AC-1: the home store reads them with the rest; a failed read hides just the reviews', async () => {
    const BASE = 'https://s/v1/projects/p/databases/(default)/documents'
    const QUERY = `${BASE}:runQuery?key=k`
    const isReviews = (init?: RequestInit) =>
      typeof init?.body === 'string' && init.body.includes('"reviews"')
    const rose = () => new Response(JSON.stringify({ fields: { name: { stringValue: 'Rose' } } }))
    const answer = (reviews: () => Response) =>
      vi.fn((...[url, init]: [string, RequestInit?]) =>
        Promise.resolve(url !== QUERY ? rose() : isReviews(init) ? reviews() : new Response('[]')),
      )
    const ok = answer(
      () =>
        new Response(
          JSON.stringify([
            { document: approvedDoc('r1') },
            { document: approvedDoc('r2', { approved: { booleanValue: false } }) },
            { readTime: '2026-12-21T05:30:00Z' },
          ]),
        ),
    )
    const home = await restHomeStore(BASE, 'k', ok as unknown as typeof fetch).load()
    expect(home?.reviews).toEqual([{ id: 'r1', firstName: 'Priya', rating: 5, comment: 'Lovely.' }])
    const call = ok.mock.calls.find(([url, init]) => url === QUERY && isReviews(init))
    expect(JSON.parse(call?.[1]?.body as string)).toEqual(reviewsQuery())

    const failing = answer(() => new Response('{}', { status: 403 }))
    const partial = await restHomeStore(BASE, 'k', failing as unknown as typeof fetch).load()
    expect(partial?.name).toBe('Rose')
    expect(partial?.reviews).toBeNull()
  })

  it('AC-1 (C-085): the first name shown is the first word of her name, at most 30 characters', () => {
    expect(firstNameOf('  Meena   Kumari ')).toBe('Meena')
    expect(firstNameOf('')).toBe('')
    // Review fix: initials and titles first, as names are often written here, never become "the first name".
    expect(firstNameOf('K. Lakshmi')).toBe('Lakshmi')
    expect(firstNameOf('Dr Meena Rao')).toBe('Meena')
    expect(firstNameOf('Smt. K V Padma')).toBe('Padma')
    expect(firstNameOf('Mrs.Asha')).toBe('Asha')
    expect(firstNameOf('Ms Jo')).toBe('Jo')
    expect(firstNameOf('K.')).toBe('')
    expect(firstNameOf('A'.repeat(40))).toBe('A'.repeat(30))
  })

  it('V-1: a review that is not approved is never shown, even if a read returns it', () => {
    expect(readReview(approvedDoc('w1', { approved: { booleanValue: false } }))).toEqual([])
    expect(readReview(approvedDoc('w2', { approved: { stringValue: 'true' } }))).toEqual([])
    expect(readReview(approvedDoc('w3', { approved: undefined }))).toEqual([])
  })
})
