import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { routes } from '../../app/routes'
import { AuthBackendContext } from '../../auth/backend'
import { axeViolations } from '../../test/axe'
import { signedInOwner } from '../../test/fakeAuth'
import { QuietOwnerToday } from '../../test/ownerToday'
import {
  CustomerRecordStoreContext,
  type CustomerRecord,
  type CustomerRecordStore,
} from './customerRecordStore'
import { CustomerStoreContext, type CustomerStore } from './customerStore'
import { countsLine, historyCounts, historyLine, historyRows, type PastBooking } from './history'

const TODAY = '2026-12-28'
const item = (name: string) => ({ kind: 'service' as const, id: name, name, price: 100, minutes: 30 })
const booking = (id: string, date: string, status: string, ...names: string[]): PastBooking => ({
  id,
  date,
  start: '10:00',
  status,
  items: names.map(item),
})

const BOOKINGS: PastBooking[] = [
  booking('b1', '2026-10-18', 'done', 'Threading'),
  booking('b2', '2026-11-15', 'done', 'Threading', 'Fruit facial'),
  booking('b3', '2026-09-20', 'no-show', 'Waxing'),
  booking('b4', '2026-12-02', 'cancelled', 'Pedicure'),
  booking('b5', '2026-12-30', 'confirmed', 'Manicure'),
  booking('b6', '2026-12-29', 'requested', 'Bleach'),
  booking('b7', '2025-12-12', 'done', 'Bridal makeup'),
  booking('b8', '2026-11-01', 'declined', 'Hair spa'),
  booking('b9', '2026-11-02', 'expired', 'Hair spa'),
  booking('b10', '2026-11-03', 'suggested', 'Hair spa'),
]

const RECORD: CustomerRecord = {
  customer: { id: 'c1', name: 'Priya Sharma', phone: '9876543210' },
  bookings: BOOKINGS,
  note: 'Sensitive skin — use honey wax.',
}

describe('customer history (unit)', () => {
  it('AC-1: every visit and no-show, newest first; requests, cancellations and upcoming bookings are not visits', () => {
    const rows = historyRows(BOOKINGS)
    expect(rows.map((r) => historyLine(r, TODAY))).toEqual([
      '15 Nov · Threading, Fruit facial · Done',
      '18 Oct · Threading · Done',
      '20 Sep · Waxing · No-show',
      '12 Dec 2025 · Bridal makeup · Done',
    ])
    expect(historyCounts(rows)).toEqual({ visits: 3, noShows: 1 })
    expect(countsLine(historyCounts(rows))).toBe('3 visits · 1 no-show')
    expect(countsLine({ visits: 1, noShows: 2 })).toBe('1 visit · 2 no-shows')
    expect(countsLine({ visits: 0, noShows: 0 })).toBe('No visits yet')
    expect(historyLine(historyRows([booking('t', TODAY, 'done', 'Threading')])[0], TODAY)).toBe(
      'Today · Threading · Done',
    )
  })
})

function recordStore(
  load: CustomerRecordStore['load'],
  saveNote: CustomerRecordStore['saveNote'] = () => Promise.resolve(),
): CustomerRecordStore {
  return {
    now: () => new Date('2026-12-28T06:30:00Z'), // 12:00 in India
    load: vi.fn(load),
    saveNote: vi.fn(saveNote),
  }
}

function renderAt(path: string, store: CustomerRecordStore, list?: CustomerStore) {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  const page = (
    <CustomerRecordStoreContext.Provider value={store}>
      <RouterProvider router={router} />
    </CustomerRecordStoreContext.Provider>
  )
  return render(
    <AuthBackendContext.Provider value={signedInOwner()}>
      <QuietOwnerToday>
        {list ? <CustomerStoreContext.Provider value={list}>{page}</CustomerStoreContext.Provider> : page}
      </QuietOwnerToday>
    </AuthBackendContext.Provider>,
  )
}

describe('customer record screen', () => {
  it("AC-1: the owner opens a customer's record and sees every visit, no-shows and her private note", async () => {
    const store = recordStore(() => Promise.resolve(RECORD))
    const { container } = renderAt('/owner/customers/c1', store)
    expect(await screen.findByRole('heading', { name: 'Priya Sharma', level: 1 })).toBeVisible()
    expect(store.load).toHaveBeenCalledWith('c1')
    expect(screen.getByText('98765 43210 · 3 visits · 1 no-show')).toBeVisible()
    const history = screen.getByRole('list', { name: 'History' })
    expect(
      within(history)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual([
      '15 Nov · Threading, Fruit facial · Done',
      '18 Oct · Threading · Done',
      '20 Sep · Waxing · No-show',
      '12 Dec 2025 · Bridal makeup · Done',
    ])
    expect(screen.getByRole('textbox', { name: 'Private note' })).toHaveValue(
      'Sensitive skin — use honey wax.',
    )
    expect(screen.getByText('Only you can see this note.')).toBeVisible()
    expect(await axeViolations(container)).toEqual([])
  })

  it('AC-1: she saves a private note; a failed save keeps her text and says so', async () => {
    let fail = false
    const store = recordStore(
      () => Promise.resolve(RECORD),
      () => (fail ? Promise.reject(new Error('offline')) : Promise.resolve()),
    )
    renderAt('/owner/customers/c1', store)
    const note = await screen.findByRole('textbox', { name: 'Private note' })
    await userEvent.clear(note)
    await userEvent.type(note, 'Prefers mornings')
    await userEvent.click(screen.getByRole('button', { name: 'Save note' }))
    expect(store.saveNote).toHaveBeenCalledWith('c1', 'Prefers mornings')
    expect(await screen.findByRole('status')).toHaveTextContent('Note saved.')
    fail = true
    await userEvent.type(note, ', likes chai')
    await userEvent.click(screen.getByRole('button', { name: 'Save note' }))
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't save the note. Try again.")
    expect(note).toHaveValue('Prefers mornings, likes chai')
  })

  it('AC-1: loading, then an error with Try again, then the record', async () => {
    let rejectFirst: (e: Error) => void = () => undefined
    const first = new Promise<CustomerRecord | null>((_, reject) => {
      rejectFirst = reject
    })
    let calls = 0
    const store = recordStore(() => (++calls === 1 ? first : Promise.resolve(RECORD)))
    renderAt('/owner/customers/c1', store)
    expect(await screen.findByRole('status', { name: 'Loading customer' })).toBeVisible()
    rejectFirst(new Error('offline'))
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent("Couldn't load this customer. Try again in a moment.")
    await userEvent.click(within(alert).getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('heading', { name: 'Priya Sharma', level: 1 })).toBeVisible()
  })

  it('AC-1: an unknown customer says so; a customer with no visits says No visits yet', async () => {
    const { unmount } = renderAt(
      '/owner/customers/zz',
      recordStore(() => Promise.resolve(null)),
    )
    expect(await screen.findByRole('heading', { name: 'Customer not found' })).toBeVisible()
    expect(screen.getByRole('link', { name: 'Back to Customers' })).toHaveAttribute(
      'href',
      '/owner/customers',
    )
    unmount()
    renderAt(
      '/owner/customers/c1',
      recordStore(() => Promise.resolve({ ...RECORD, bookings: [], note: '' })),
    )
    expect(await screen.findByText('98765 43210 · No visits yet')).toBeVisible()
    expect(screen.getByText('No visits yet', { selector: 'p' })).toBeVisible()
    expect(screen.getByRole('textbox', { name: 'Private note' })).toHaveValue('')
  })

  it('AC-1: a customer on the list opens her record, and Back returns to the list', async () => {
    const list: CustomerStore = {
      now: () => new Date('2026-12-28T06:30:00Z'),
      load: () => Promise.resolve({ customers: [RECORD.customer], visits: [] }),
    }
    renderAt(
      '/owner/customers',
      recordStore(() => Promise.resolve(RECORD)),
      list,
    )
    await userEvent.click(await screen.findByRole('link', { name: /^Priya Sharma/ }))
    expect(await screen.findByRole('heading', { name: 'Priya Sharma', level: 1 })).toBeVisible()
    await userEvent.click(screen.getByRole('link', { name: 'Back to Customers' }))
    expect(await screen.findByRole('heading', { name: 'Customers', level: 1 })).toBeVisible()
  })
})
