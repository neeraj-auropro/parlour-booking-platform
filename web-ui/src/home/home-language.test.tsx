// LNG-001 (Q2): the home page, header and tab bar in Telugu; English stays exactly as before.
import { cleanup, render, screen, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { routes } from '../app/routes'
import { translate } from '../i18n/catalogue'
import { formatter } from '../i18n/format'
import { I18nProvider } from '../i18n/I18nProvider'
import type { Language } from '../i18n/languages'
import { HomeStoreContext, type ParlourHome } from './homeStore'
import { endsInLabel } from './offers'
import { statusLabel } from './openNow'

// Monday 21 Dec 2026, 11:00 in the parlour (+05:30).
const MON_11 = new Date('2026-12-21T11:00:00+05:30')
const HOME: ParlourHome = {
  name: 'Rose Parlour',
  tagline: '',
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
  offers: [
    {
      id: 'o1',
      title: 'Facial 20% off',
      endsAt: new Date(MON_11.getTime() + 2 * 86_400_000 + 4 * 3_600_000),
    },
  ],
  reviews: [
    { id: 'r1', rating: 4, comment: 'Lovely', firstName: 'Asha' },
    { id: 'r2', rating: 5, comment: '', firstName: '' },
  ],
}
const TELUGU_DIGITS = /[౦-౯]/

function setup(lang: Language) {
  const router = createMemoryRouter(routes, { initialEntries: ['/'] })
  render(
    <I18nProvider initial={lang}>
      <HomeStoreContext.Provider value={{ load: () => Promise.resolve(HOME), now: () => MON_11 }}>
        <RouterProvider router={router} />
      </HomeStoreContext.Provider>
    </I18nProvider>,
  )
}

beforeEach(() => {
  localStorage.clear()
})
afterEach(cleanup)

describe('home page in Telugu (LNG-001)', () => {
  it('AC-2: Telugu home: the app text is Telugu, what the owner typed stays as typed', async () => {
    setup('te')
    const te = (k: Parameters<typeof translate>[1], p?: Record<string, string | number>) =>
      translate('te', k, p)
    expect(await screen.findByRole('heading', { level: 1, name: 'Rose Parlour' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: te('home.taglineDefault') })).toBeInTheDocument()
    expect(screen.getByText(te('home.heroText'))).toBeInTheDocument()
    expect(screen.getByRole('link', { name: te('home.bookNow') })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: te('home.callLabel') })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: te('home.hours.title') })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: te('home.location.title') })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: te('home.reviews.title') })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: te('home.reviews.starsLabel', { count: 4 }) })).toBeInTheDocument()
    // LNG-002: a review with no first name is signed in her language, not "A customer"
    expect(screen.getByText(`— ${te('home.reviews.anonymous')}`)).toBeInTheDocument()
    expect(screen.getByText('Facial 20% off')).toBeInTheDocument()
    expect(screen.getByText('Lovely')).toBeInTheDocument()
    const nav = screen.getByRole('navigation', { name: te('nav.mainLabel') })
    for (const k of ['nav.home', 'nav.services', 'nav.bookings', 'nav.me'] as const)
      expect(within(nav).getByRole('link', { name: te(k) })).toBeInTheDocument()
    // the week's days and times in Telugu, digits 0–9
    const hours = screen.getByRole('region', { name: te('home.hours.title') })
    expect(within(hours).getByText(formatter('te').weekday('mon'))).toBeInTheDocument()
    expect(hours.textContent).not.toMatch(/Monday|Closed/)
    expect(document.body.textContent).not.toMatch(TELUGU_DIGITS)
  })

  it('AC-5: Telugu open-now badge and offer countdown use the digits 0–9 and Telugu words', async () => {
    setup('te')
    await screen.findByRole('heading', { level: 1, name: 'Rose Parlour' })
    const badge = statusLabel({ kind: 'open', until: '13:30', closing: false }, 'te')
    expect(screen.getByText(badge)).toBeInTheDocument()
    expect(badge).toContain(formatter('te').time('13:30'))
    const ends = endsInLabel(2 * 86_400_000 + 4 * 3_600_000, 'te')
    expect(screen.getByText(ends)).toBeInTheDocument()
    expect(ends).toMatch(/2/)
    expect(ends).not.toMatch(/days|hrs|Ends/)
  })

  it('AC-5: English labels are exactly as before', () => {
    expect(statusLabel({ kind: 'open', until: '20:00', closing: true })).toBe('Open now · closes 8:00 PM')
    expect(statusLabel({ kind: 'open', until: '13:30', closing: false })).toBe('Open now · until 1:30 PM')
    expect(statusLabel({ kind: 'opens', at: '10:00' })).toBe('Opens at 10:00 AM')
    expect(statusLabel({ kind: 'closed' })).toBe('Closed today')
    expect(endsInLabel(2 * 86_400_000 + 4 * 3_600_000)).toBe('Ends in 2 days 4 hrs')
    expect(endsInLabel(86_400_000)).toBe('Ends in 1 day')
    expect(endsInLabel(3_600_000 + 20 * 60_000)).toBe('Ends in 1 hr 20 min')
    expect(endsInLabel(35 * 60_000)).toBe('Ends in 35 min')
    expect(endsInLabel(1000)).toBe('Ends in less than a minute')
    expect(statusLabel({ kind: 'closed' }, 'te')).toBe(translate('te', 'home.open.closedToday'))
  })
})
