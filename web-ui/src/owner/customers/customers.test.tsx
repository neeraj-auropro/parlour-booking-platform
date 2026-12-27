import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { routes } from '../../app/routes'
import { AuthBackendContext } from '../../auth/backend'
import { axeViolations } from '../../test/axe'
import { signedInOwner } from '../../test/fakeAuth'
import { RequestStoreContext, type RequestStore } from '../requests/requestStore'
import { TodayStoreContext, type TodayStore } from '../today/todayStore'
import { CustomerStoreContext, type CustomerData, type CustomerStore } from './customerStore'
import { customerRows, matches, visitLine } from './customers'

const DATA: CustomerData = {
  customers: [
    { id: 'c1', name: 'Priya Sharma', phone: '9876543210' },
    { id: 'c2', name: 'Sneha', phone: '9123456789' },
    { id: 'c3', name: 'ananya', phone: '9988776655' },
  ],
  visits: [
    { customerId: 'c1', date: '2026-11-15' },
    { customerId: 'c1', date: '2026-10-18' },
    { customerId: 'c1', date: '2026-09-20' },
    { customerId: 'c2', date: '2026-12-02' },
    { customerId: 'gone', date: '2026-12-01' },
  ],
}

describe('customer rows', () => {
  it('AC-1: visit count and last visit come from Done bookings; most recent visit first, then by name', () => {
    const rows = customerRows(DATA)
    expect(rows.map((r) => [r.name, r.visits, r.lastVisit])).toEqual([
      ['Sneha', 1, '2026-12-02'],
      ['Priya Sharma', 3, '2026-11-15'],
      ['ananya', 0, null],
    ])
    expect(rows.map((r) => visitLine(r, '2026-12-27'))).toEqual([
      '1 visit · last 2 Dec',
      '3 visits · last 15 Nov',
      'No visits yet',
    ])
  })

  it('AC-1: the last visit says "today", and gives the year when it is not this year', () => {
    const row = { id: 'c', name: 'Priya', phone: '9876543210', visits: 2 }
    expect(visitLine({ ...row, lastVisit: '2026-12-27' }, '2026-12-27')).toBe('2 visits · last today')
    expect(visitLine({ ...row, lastVisit: '2025-12-02' }, '2026-12-27')).toBe('2 visits · last 2 Dec 2025')
    expect(visitLine({ ...row, lastVisit: '2026-01-05' }, '2027-01-02')).toBe('2 visits · last 5 Jan 2026')
  })

  it('AC-1: search matches the name in any case, or the digits of the number with +91, spaces or dashes', () => {
    const [sneha, priya, ananya] = customerRows(DATA)
    expect(matches(priya, 'priya')).toBe(true)
    expect(matches(priya, '  SHARMA ')).toBe(true)
    expect(matches(ananya, 'Anan')).toBe(true)
    expect(matches(sneha, 'priya')).toBe(false)
    expect(matches(priya, '98765')).toBe(true)
    expect(matches(priya, '+91 98765 43210')).toBe(true)
    expect(matches(priya, '987-654')).toBe(true)
    expect(matches(priya, '91 98765 43210')).toBe(true)
    expect(matches(priya, '098765 43210')).toBe(true)
    expect(matches(priya, '+919876543210')).toBe(true)
    expect(matches(sneha, '98765')).toBe(false)
    expect(matches(sneha, '')).toBe(true)
  })
})

function storeWith(load: CustomerStore['load']): CustomerStore {
  // "Now" is Sunday 27 Dec 2026, 12:00 in India.
  return { now: () => new Date('2026-12-27T06:30:00Z'), load: vi.fn(load) }
}

// Today (ADM-001) is reached by Back to Today: an empty day with no requests.
const NOW = new Date('2026-12-27T06:30:00Z')
const emptyToday: TodayStore = {
  now: () => NOW,
  watch: (_date, cb) => {
    cb([])
    return () => undefined
  },
}
const noRequests: RequestStore = {
  now: () => NOW,
  watch: (cb) => {
    cb({ requests: [], menu: { categories: [], services: [], packages: [] } })
    return () => undefined
  },
  confirm: vi.fn(() => Promise.resolve(null)),
  decline: vi.fn(() => Promise.resolve(null)),
  approveReschedule: vi.fn(() => Promise.resolve()),
  declineReschedule: vi.fn(() => Promise.resolve()),
  suggestTimes: vi.fn(() => Promise.resolve({ days: [], times: [] })),
  suggest: vi.fn(() => Promise.resolve(null)),
}

function renderList(store: CustomerStore, initial = '/owner/customers') {
  const router = createMemoryRouter(routes, { initialEntries: [initial] })
  return render(
    <AuthBackendContext.Provider value={signedInOwner()}>
      <RequestStoreContext.Provider value={noRequests}>
        <TodayStoreContext.Provider value={emptyToday}>
          <CustomerStoreContext.Provider value={store}>
            <RouterProvider router={router} />
          </CustomerStoreContext.Provider>
        </TodayStoreContext.Provider>
      </RequestStoreContext.Provider>
    </AuthBackendContext.Provider>,
  )
}

describe('customer list screen', () => {
  it('AC-1: the owner searches by name or number and sees matching customers with visits and last visit', async () => {
    const { container } = renderList(storeWith(() => Promise.resolve(DATA)))
    expect(await screen.findByRole('heading', { name: 'Customers' })).toBeVisible()
    const list = await screen.findByRole('list', { name: 'Customers' })
    expect(
      within(list)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['SSneha1 visit · last 2 Dec', 'PPriya Sharma3 visits · last 15 Nov', 'AananyaNo visits yet'])
    expect(await axeViolations(container)).toEqual([])
    const search = screen.getByRole('searchbox', { name: 'Search' })
    expect(search).toHaveAttribute('placeholder', 'Name or phone')
    expect(screen.getByRole('status')).toHaveTextContent('3 customers')
    await userEvent.type(search, 'priya')
    expect(screen.getByRole('status')).toHaveTextContent('1 customer')
    expect(
      within(list)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['PPriya Sharma3 visits · last 15 Nov'])
    await userEvent.clear(search)
    await userEvent.type(search, '91234')
    expect(
      within(list)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['SSneha1 visit · last 2 Dec'])
    await userEvent.clear(search)
    await userEvent.type(search, 'zz')
    expect(screen.getByRole('status')).toHaveTextContent('No customer matches “zz”.')
  })

  it("AC-1: Back to Today returns to the owner's Today screen", async () => {
    renderList(storeWith(() => Promise.resolve(DATA)))
    await userEvent.click(await screen.findByRole('link', { name: 'Back to Today' }))
    expect(await screen.findByRole('link', { name: 'Customers' })).toBeVisible()
  })

  it('AC-1: loading, then an error with Try again, then the list', async () => {
    let rejectFirst: (e: Error) => void = () => undefined
    const first = new Promise<CustomerData>((_, reject) => {
      rejectFirst = reject
    })
    let calls = 0
    const store = storeWith(() => (++calls === 1 ? first : Promise.resolve(DATA)))
    renderList(store)
    // The first load is held open, so the skeleton is seen before the error replaces it.
    expect(await screen.findByRole('status', { name: 'Loading customers' })).toBeVisible()
    rejectFirst(new Error('offline'))
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent("Couldn't load your customers. Try again in a moment.")
    await userEvent.click(within(alert).getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('Priya Sharma')).toBeVisible()
    expect(store.load).toHaveBeenCalledTimes(2)
  })

  it('AC-1: with no customers yet, says people appear after their first booking', async () => {
    renderList(storeWith(() => Promise.resolve({ customers: [], visits: [] })))
    expect(await screen.findByText('No customers yet')).toBeVisible()
    expect(screen.getByText('People appear here after their first booking.')).toBeVisible()
  })

  it("AC-1: the owner's Today screen links to Customers", async () => {
    renderList(
      storeWith(() => Promise.resolve(DATA)),
      '/owner',
    )
    await userEvent.click(await screen.findByRole('link', { name: 'Customers' }))
    expect(await screen.findByRole('heading', { name: 'Customers' })).toBeVisible()
  })
})
