import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { routes } from '../app/routes'
import { axeViolations } from '../test/axe'
import { fromRest, mapsHref, readHome, restHomeStore, takeEarlyRead, telHref, whatsappHref } from './homeData'
import { HomeStoreContext, type HomeStore, type ParlourHome } from './homeStore'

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
}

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
    const store = restHomeStore('https://s', 'k', get, () => Promise.resolve(body('Early')))
    expect((await store.load())?.name).toBe('Early')
    expect(get).not.toHaveBeenCalled()
    expect((await store.load())?.name).toBe('Fresh')
    expect(get).toHaveBeenCalledTimes(1)
  })

  it('AC-1: an early read is used only on a fresh page load, never one left over from minutes ago', () => {
    const w = window as unknown as { parlourHome?: Promise<Response> }
    const read = Promise.resolve(new Response('{}'))
    w.parlourHome = read
    expect(takeEarlyRead(9_000)).toBe(read)
    expect(w.parlourHome).toBeUndefined()
    w.parlourHome = read
    expect(takeEarlyRead(60_000)).toBeUndefined()
    expect(w.parlourHome).toBeUndefined()
  })
})
