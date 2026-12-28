import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { routes } from '../app/routes'
import { axeViolations } from '../test/axe'
import { fromRest, mapsHref, readHome, restHomeStore, takeEarlyRead, telHref, whatsappHref } from './homeData'
import { HomeStoreContext, type HomeStore, type ParlourHome } from './homeStore'
import { offersQuery } from './offers'

const HOME: ParlourHome = {
  name: 'Rose Parlour',
  tagline: 'Beauty care, by appointment',
  area: 'Sample Area, Hyderabad',
  phone: '+91 90000 00000',
  hours: {
    mon: { open: '10:00', close: '20:00' },
    tue: null,
    wed: { open: '10:00', close: '20:00' },
    thu: { open: '10:00', close: '20:00' },
    fri: { open: '10:00', close: '20:00' },
    sat: { open: '09:00', close: '21:00' },
    sun: { open: '09:00', close: '14:00' },
  },
  breaks: [{ start: '13:30', end: '14:30' }],
  blocks: [],
  offers: [],
  reviews: [],
}
// Monday 21 Dec 2026, 11:00 in the parlour (+05:30).
const MON_11 = new Date('2026-12-21T11:00:00+05:30')

function deferred() {
  let resolve!: (v: ParlourHome | null) => void
  let reject!: (e: unknown) => void
  const promise = new Promise<ParlourHome | null>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function setup(store: HomeStore) {
  const router = createMemoryRouter(routes, { initialEntries: ['/'] })
  render(
    <HomeStoreContext.Provider value={store}>
      <RouterProvider router={router} />
    </HomeStoreContext.Provider>,
  )
  return router
}

describe('home page', () => {
  it('AC-1: shows the parlour name, hero image, Book now, timings, location and call buttons', async () => {
    const router = setup({ load: () => Promise.resolve(HOME) })
    expect(await screen.findByRole('heading', { level: 1, name: 'Rose Parlour' })).toBeInTheDocument()
    const hero = screen.getByRole('region', { name: 'Beauty care, by appointment' })
    expect(within(hero).getByRole('img', { name: /illustration/i })).toBeInTheDocument()
    expect(within(hero).getByText('Sample Area, Hyderabad')).toBeInTheDocument()

    // Timings: every day, the weekly off and the break, in 12-hour time.
    const hours = screen.getByRole('region', { name: 'Hours' })
    expect(within(hours).getByText('Monday').nextSibling).toHaveTextContent('10:00 AM – 8:00 PM')
    expect(within(hours).getByText('Tuesday').nextSibling).toHaveTextContent('Closed')
    expect(within(hours).getByText('Sunday').nextSibling).toHaveTextContent('9:00 AM – 2:00 PM')
    expect(hours).toHaveTextContent('Break 1:30 PM – 2:30 PM')

    // Location with directions; call and WhatsApp buttons on the parlour's number.
    const where = screen.getByRole('region', { name: 'Location' })
    expect(where).toHaveTextContent('Sample Area, Hyderabad')
    expect(within(where).getByRole('link', { name: /Get directions/ })).toHaveAttribute(
      'href',
      'https://www.google.com/maps/search/?api=1&query=Rose%20Parlour%2C%20Sample%20Area%2C%20Hyderabad',
    )
    expect(screen.getByRole('link', { name: 'Call the parlour' })).toHaveAttribute(
      'href',
      'tel:+919000000000',
    )
    expect(screen.getByRole('link', { name: 'Chat on WhatsApp (opens WhatsApp)' })).toHaveAttribute(
      'href',
      'https://wa.me/919000000000',
    )
    expect(await axeViolations(document.body, { page: true })).toEqual([])

    await userEvent.setup().click(within(hero).getByRole('link', { name: 'Book now' }))
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/menu')
    })
  })

  it('V-1: skeletons show while the parlour details load; Book now is there from the first paint', async () => {
    const pending = deferred()
    setup({ load: () => pending.promise })
    // Never blank: the hero, its image and Book now are drawn at once; the details are skeletons.
    expect(await screen.findByRole('link', { name: 'Book now' })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: /illustration/i })).toBeInTheDocument()
    expect(screen.getAllByRole('status', { name: /Loading/ }).length).toBeGreaterThanOrEqual(2)
    expect(screen.getByRole('main')).not.toBeEmptyDOMElement()
    expect(screen.queryByRole('link', { name: 'Call the parlour' })).toBeNull()
    expect(await axeViolations(document.body, { page: true })).toEqual([])

    pending.resolve(HOME)
    expect(await screen.findByRole('heading', { level: 1, name: 'Rose Parlour' })).toBeInTheDocument()
    expect(screen.queryAllByRole('status', { name: /Loading/ })).toEqual([])
  })

  it('error: says the details could not load, Book now still works, and Try again loads them', async () => {
    const load = vi
      .fn<HomeStore['load']>()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(HOME)
    setup({ load })
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load the parlour's details.")
    // Not the placeholder name, which would look like the parlour's real name (PR review finding).
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Welcome')
    expect(screen.getByRole('link', { name: 'Book now' })).toBeInTheDocument()
    expect(await axeViolations(document.body, { page: true })).toEqual([])
    await userEvent.setup().click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Rose Parlour' })).toBeInTheDocument()
    expect(load).toHaveBeenCalledTimes(2)
  })

  it('empty: before the parlour is set up it shows a placeholder name and no call buttons', async () => {
    setup({ load: () => Promise.resolve(null) })
    expect(await screen.findByRole('heading', { level: 1, name: 'Parlour' })).toBeInTheDocument()
    expect(screen.getByText('Hours coming soon.')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Call the parlour' })).toBeNull()
    expect(screen.getByRole('link', { name: 'Book now' })).toBeInTheDocument()
  })
})

describe('home data', () => {
  it('AC-1: reads settings/parlour from the Firestore REST shape; broken fields fall back safely', () => {
    const fields = fromRest({
      name: { stringValue: 'Rose Parlour' },
      whatsapp: { stringValue: '+91 90000 00000' },
      hours: {
        mapValue: {
          fields: {
            mon: {
              mapValue: { fields: { open: { stringValue: '10:00' }, close: { stringValue: '20:00' } } },
            },
            tue: { nullValue: null },
            wed: { stringValue: 'garbage' },
          },
        },
      },
      breaks: {
        arrayValue: {
          values: [
            { mapValue: { fields: { start: { stringValue: '13:30' }, end: { stringValue: '14:30' } } } },
          ],
        },
      },
      capacity: { integerValue: '1' },
    })
    const home = readHome(fields)
    expect(home.name).toBe('Rose Parlour')
    expect(home.tagline).toBe('')
    expect(home.phone).toBe('+91 90000 00000')
    expect(home.hours.mon).toEqual({ open: '10:00', close: '20:00' })
    expect(home.hours.tue).toBeNull()
    expect(home.hours.wed).toBeNull()
    expect(home.hours.sun).toBeNull()
    expect(home.breaks).toEqual([{ start: '13:30', end: '14:30' }])
    expect(fields.capacity).toBe(1)
  })

  it('AC-1: links: tel and WhatsApp use the digits only; none for a missing number', () => {
    expect(telHref('+91 90000-00000')).toBe('tel:+919000000000')
    expect(whatsappHref('+91 90000 00000')).toBe('https://wa.me/919000000000')
    expect(telHref('')).toBeNull()
    expect(whatsappHref('12')).toBeNull()
  })

  it('fix: a number saved the Indian way (10 digits, 0-prefixed) gets +91 in both links, never another country', () => {
    // "90000 00000" alone would be read by WhatsApp as +90 (Turkey) without the country code.
    for (const saved of ['90000 00000', '9000000000', '090000 00000', '+91 90000 00000', '919000000000']) {
      expect(whatsappHref(saved), saved).toBe('https://wa.me/919000000000')
      expect(telHref(saved), saved).toBe('tel:+919000000000')
    }
    // A full international number is kept as it is.
    expect(whatsappHref('+44 7700 900123')).toBe('https://wa.me/447700900123')
    expect(telHref('+44 7700 900123')).toBe('tel:+447700900123')
    expect(telHref('12345')).toBeNull()
    expect(mapsHref('A & B', 'X')).toBe('https://www.google.com/maps/search/?api=1&query=A%20%26%20B%2C%20X')
  })

  it('AC-1: the REST store reads the public document once; a missing document is "not set up"; failures reject', async () => {
    const ok = vi.fn(() =>
      Promise.resolve(new Response(JSON.stringify({ fields: { name: { stringValue: 'Rose' } } }))),
    )
    const home = await restHomeStore(
      'https://store.test/v1/projects/p/databases/(default)/documents',
      'k',
      ok,
    ).load()
    expect(home?.name).toBe('Rose')
    expect(ok).toHaveBeenCalledWith(
      'https://store.test/v1/projects/p/databases/(default)/documents/settings/parlour?key=k',
    )
    const missing = vi.fn(() => Promise.resolve(new Response('{}', { status: 404 })))
    expect(await restHomeStore('https://s', 'k', missing).load()).toBeNull()
    const broken = vi.fn(() => Promise.resolve(new Response('{}', { status: 500 })))
    await expect(restHomeStore('https://s', 'k', broken).load()).rejects.toThrow()
  })

  it('AC-1: uses the read index.html started while the app downloaded, once; Try again fetches afresh', async () => {
    const body = (name: string) => new Response(JSON.stringify({ fields: { name: { stringValue: name } } }))
    const get = vi.fn(() => Promise.resolve(body('Fresh')))
    const store = restHomeStore('https://s', 'k', get, () => ({
      settings: Promise.resolve(body('Early')),
      blocks: Promise.resolve(new Response('{}')),
      offers: Promise.resolve(new Response('[]')),
      reviews: Promise.resolve(new Response('[]')),
    }))
    expect((await store.load())?.name).toBe('Early')
    expect(get).not.toHaveBeenCalled()
    expect((await store.load())?.name).toBe('Fresh')
    expect(get).toHaveBeenCalledTimes(4) // settings, blocks, offers (CX-004) and reviews (CX-008), afresh
  })

  it('AC-1: an early read is used only on a fresh page load, never one left over from minutes ago', () => {
    const w = window as unknown as { parlourHome?: unknown }
    const read = {
      settings: Promise.resolve(new Response('{}')),
      blocks: Promise.resolve(new Response('{}')),
    }
    w.parlourHome = read
    expect(takeEarlyRead(9_000)).toBe(read)
    expect(w.parlourHome).toBeUndefined()
    w.parlourHome = read
    expect(takeEarlyRead(60_000)).toBeUndefined()
    expect(w.parlourHome).toBeUndefined()
  })

  it('AC-1 (CX-003): reads only blocks that end today or later (one query); a failed read hides just the badge', async () => {
    const BASE = 'https://s/v1/projects/p/databases/(default)/documents'
    const QUERY = `${BASE}:runQuery?key=k`
    // `init` is recorded by the mock and checked below (method and query body).
    const get = vi.fn((...[url]: [string, RequestInit?]) =>
      Promise.resolve(
        url === QUERY
          ? new Response(
              JSON.stringify([
                {
                  document: {
                    name: 'projects/p/databases/(default)/documents/blocks/b1',
                    fields: {
                      from: { stringValue: '2026-12-25' },
                      to: { stringValue: '2026-12-25' },
                      start: { nullValue: null },
                      end: { nullValue: null },
                      reason: { stringValue: 'Christmas' },
                    },
                  },
                },
                { readTime: '2026-12-21T05:30:00Z' }, // a result row without a document
              ]),
            )
          : new Response(JSON.stringify({ fields: { name: { stringValue: 'Rose' } } })),
      ),
    )
    const today = () => '2026-12-21'
    const home = await restHomeStore(BASE, 'k', get as unknown as typeof fetch, undefined, today).load()
    expect(home?.blocks).toEqual([
      { id: 'b1', from: '2026-12-25', to: '2026-12-25', start: null, end: null, reason: 'Christmas' },
    ])
    const call = get.mock.calls.find(([url]) => url === QUERY)
    expect(call?.[1]?.method).toBe('POST')
    expect(JSON.parse(call?.[1]?.body as string)).toEqual({
      structuredQuery: {
        from: [{ collectionId: 'blocks' }],
        where: {
          fieldFilter: {
            field: { fieldPath: 'to' },
            op: 'GREATER_THAN_OR_EQUAL',
            value: { stringValue: '2026-12-21' },
          },
        },
      },
    })
    // The blocks read fails but the details load: everything shows except the badge (blocks unknown = null).
    const noBlocks = vi.fn((url: string) =>
      Promise.resolve(
        url === QUERY
          ? new Response('{}', { status: 500 })
          : new Response(JSON.stringify({ fields: { name: { stringValue: 'Rose' } } })),
      ),
    )
    const partial = await restHomeStore(
      BASE,
      'k',
      noBlocks as unknown as typeof fetch,
      undefined,
      today,
    ).load()
    expect(partial?.name).toBe('Rose')
    expect(partial?.blocks).toBeNull()
  })
})

describe('open now badge on the home page', () => {
  it('AC-1 (CX-003): the home page reads Open now, Opens at or Closed today', async () => {
    setup({ load: () => Promise.resolve(HOME), now: () => MON_11 })
    expect(await screen.findByText('Open now · until 1:30 PM')).toBeInTheDocument()
    cleanup()
    const holiday = {
      id: 'x',
      from: '2026-12-21',
      to: '2026-12-21',
      start: null,
      end: null,
      reason: 'Pongal',
    }
    setup({ load: () => Promise.resolve({ ...HOME, blocks: [holiday] }), now: () => MON_11 })
    expect(await screen.findByText('Closed today')).toBeInTheDocument()
    expect(await axeViolations(document.body, { page: true })).toEqual([])
    cleanup()
    // Blocks unknown (their read failed): no badge rather than a wrong "Open now" on a holiday; the rest shows.
    setup({ load: () => Promise.resolve({ ...HOME, blocks: null }), now: () => MON_11 })
    expect(await screen.findByRole('region', { name: 'Hours' })).toBeInTheDocument()
    expect(screen.queryByText(/Open now|Opens at|Closed today/)).toBeNull()
  })

  it('AC-1 (CX-003): the badge follows the clock while the page stays open', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      let now = new Date('2026-12-21T13:29:00+05:30')
      setup({ load: () => Promise.resolve(HOME), now: () => now })
      expect(await screen.findByText('Open now · until 1:30 PM')).toBeInTheDocument()
      now = new Date('2026-12-21T13:31:00+05:30')
      await act(async () => {
        await vi.advanceTimersByTimeAsync(30_000)
      })
      expect(screen.getByText('Opens at 2:30 PM')).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('offers on the home page (CX-004)', () => {
  const offer = (id: string, title: string, endsAt: string) => ({ id, title, endsAt: new Date(endsAt) })

  it('AC-1: an active offer shows with its countdown and a link to the menu, soonest-ending first', async () => {
    const offers = [
      offer('o2', 'New year glow: 10% off pedicure', '2027-01-05T00:00:00+05:30'),
      offer('o1', 'Festive offer: 15% off facials', '2026-12-23T15:00:00+05:30'),
    ]
    setup({ load: () => Promise.resolve({ ...HOME, offers }), now: () => MON_11 })
    const region = await screen.findByRole('region', { name: 'Offers' })
    const cards = within(region).getAllByRole('article')
    expect(cards.map((c) => c.textContent)).toEqual([
      expect.stringContaining('Festive offer: 15% off facialsEnds in 2 days 4 hrs'),
      expect.stringContaining('New year glow: 10% off pedicureEnds in 14 days 13 hrs'),
    ])
    expect(
      within(cards[0]).getByRole('link', { name: 'See: Festive offer: 15% off facials' }),
    ).toHaveAttribute('href', '/menu')
    expect(await axeViolations(document.body, { page: true })).toEqual([])
  })

  it('AC-1: the countdown runs while the page is open, and the offer disappears on its own when it ends', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      let now = new Date('2026-12-21T11:00:00+05:30')
      const offers = [
        offer('soon', 'Last-hour deal', '2026-12-21T11:02:10+05:30'),
        offer('later', 'Festive offer', '2026-12-25T00:00:00+05:30'),
      ]
      setup({ load: () => Promise.resolve({ ...HOME, offers }), now: () => now })
      const region = await screen.findByRole('region', { name: 'Offers' })
      expect(within(region).getByText('Ends in 2 min')).toBeInTheDocument()
      now = new Date('2026-12-21T11:01:30+05:30')
      await act(async () => {
        await vi.advanceTimersByTimeAsync(30_000)
      })
      expect(within(region).getByText('Ends in less than a minute')).toBeInTheDocument()
      // Not at the next 30-second tick but at the very end: 40 seconds later.
      now = new Date('2026-12-21T11:02:10+05:30')
      await act(async () => {
        await vi.advanceTimersByTimeAsync(40_000)
      })
      expect(screen.queryByText('Last-hour deal')).toBeNull()
      expect(screen.getByText('Festive offer')).toBeInTheDocument()
      // When the last one ends, the whole offers section goes.
      now = new Date('2026-12-25T00:00:00+05:30')
      await act(async () => {
        document.dispatchEvent(new Event('visibilitychange'))
        await vi.advanceTimersByTimeAsync(0)
      })
      expect(screen.queryByRole('region', { name: 'Offers' })).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('AC-1: an offer that already ended, or an offers read that failed, shows no offer card', async () => {
    setup({
      load: () =>
        Promise.resolve({ ...HOME, offers: [offer('old', 'Diwali glow', '2026-12-20T00:00:00+05:30')] }),
      now: () => MON_11,
    })
    expect(await screen.findByRole('region', { name: 'Hours' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Offers' })).toBeNull()
    cleanup()
    setup({ load: () => Promise.resolve({ ...HOME, offers: null }), now: () => MON_11 })
    expect(await screen.findByRole('region', { name: 'Hours' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Offers' })).toBeNull()
  })

  it('AC-1: reads only offers still to come (one query); a failed read hides just the offers', async () => {
    const BASE = 'https://s/v1/projects/p/databases/(default)/documents'
    const QUERY = `${BASE}:runQuery?key=k`
    const isOffers = (init?: RequestInit) => typeof init?.body === 'string' && init.body.includes('"offers"')
    const rose = () => new Response(JSON.stringify({ fields: { name: { stringValue: 'Rose' } } }))
    const get = vi.fn((...[url, init]: [string, RequestInit?]) =>
      Promise.resolve(
        url !== QUERY
          ? rose()
          : isOffers(init)
            ? new Response(
                JSON.stringify([
                  {
                    document: {
                      name: 'projects/p/databases/(default)/documents/offers/o1',
                      fields: {
                        title: { stringValue: 'Festive offer: 15% off facials' },
                        endsAt: { timestampValue: '2026-12-23T09:30:00Z' },
                      },
                    },
                  },
                  // a broken document is skipped, never shown half-empty
                  { document: { name: 'x/offers/o2', fields: { title: { stringValue: 'No end' } } } },
                  { readTime: '2026-12-21T05:30:00Z' },
                ]),
              )
            : new Response('[]'),
      ),
    )
    const now = () => MON_11
    const fetchLike = get as unknown as typeof fetch
    const home = await restHomeStore(BASE, 'k', fetchLike, undefined, undefined, now).load()
    expect(home?.offers).toEqual([
      { id: 'o1', title: 'Festive offer: 15% off facials', endsAt: new Date('2026-12-23T09:30:00Z') },
    ])
    const call = get.mock.calls.find(([url, init]) => url === QUERY && isOffers(init))
    expect(call?.[1]?.method).toBe('POST')
    expect(JSON.parse(call?.[1]?.body as string)).toEqual(offersQuery(MON_11.toISOString()))

    const noOffers = vi.fn((...[url, init]: [string, RequestInit?]) =>
      Promise.resolve(
        url !== QUERY ? rose() : isOffers(init) ? new Response('{}', { status: 500 }) : new Response('[]'),
      ),
    )
    const partial = await restHomeStore(
      BASE,
      'k',
      noOffers as unknown as typeof fetch,
      undefined,
      undefined,
      now,
    ).load()
    expect(partial?.name).toBe('Rose')
    expect(partial?.blocks).toEqual([])
    expect(partial?.offers).toBeNull()

    // Headers arrive (200) but the body drops on flaky 4G: still only the offers are hidden.
    const dropped = () => {
      const r = new Response('[]')
      vi.spyOn(r, 'json').mockRejectedValue(new TypeError('network error'))
      return r
    }
    const bodyDrops = vi.fn((...[url, init]: [string, RequestInit?]) =>
      Promise.resolve(url !== QUERY ? rose() : isOffers(init) ? dropped() : new Response('[]')),
    )
    const cut = await restHomeStore(
      BASE,
      'k',
      bodyDrops as unknown as typeof fetch,
      undefined,
      undefined,
      now,
    ).load()
    expect(cut?.name).toBe('Rose')
    expect(cut?.blocks).toEqual([])
    expect(cut?.offers).toBeNull()
  })

  it('AC-1: uses the offers read index.html started early, once', async () => {
    const early = {
      settings: Promise.resolve(new Response(JSON.stringify({ fields: { name: { stringValue: 'Early' } } }))),
      blocks: Promise.resolve(new Response('[]')),
      reviews: Promise.resolve(new Response('[]')),
      offers: Promise.resolve(
        new Response(
          JSON.stringify([
            {
              document: {
                name: 'x/offers/o9',
                fields: {
                  title: { stringValue: 'Early offer' },
                  endsAt: { timestampValue: '2026-12-23T09:30:00Z' },
                },
              },
            },
          ]),
        ),
      ),
    }
    const get = vi.fn(() => Promise.resolve(new Response('[]')))
    const home = await restHomeStore('https://s', 'k', get, () => early).load()
    expect(home?.offers?.map((o) => o.title)).toEqual(['Early offer'])
    expect(get).not.toHaveBeenCalled()
  })
})
