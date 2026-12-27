import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { routes } from '../../app/routes'
import { AuthBackendContext } from '../../auth/backend'
import { axeViolations } from '../../test/axe'
import { signedInOwner } from '../../test/fakeAuth'
import type { EarningBooking } from './earnings'
import { EarningsStoreContext, type EarningsStore } from './earningsStore'

// Wednesday 23 Dec 2026, 11:00 in India.
const NOW = new Date('2026-12-23T05:30:00Z')
const done = (date: string, totalPrice: number, items: [string, number][]): EarningBooking => ({
  date,
  status: 'done',
  totalPrice,
  items: items.map(([name, price]) => ({ name, price })),
})
const BOOKINGS: EarningBooking[] = [
  done('2026-12-23', 900, [['Fruit facial', 900]]),
  done('2026-12-21', 650, [
    ['Threading', 150],
    ['Waxing', 500],
  ]),
  done('2026-12-05', 1500, [['Fruit facial', 1500]]),
  { ...done('2026-12-22', 4000, [['Bridal', 4000]]), status: 'no-show' },
  { ...done('2026-12-23', 3000, [['Hair spa', 3000]]), status: 'cancelled' },
]

function memoryStore(list: EarningBooking[] | 'never' | 'fail' = BOOKINGS) {
  let push: (l: EarningBooking[]) => void = () => undefined
  const store = {
    now: () => NOW,
    push: (l: EarningBooking[]) => {
      act(() => {
        push(l)
      })
    },
    watch: vi.fn((_from: string, cb: (l: EarningBooking[]) => void, onError: () => void) => {
      push = cb
      if (list === 'fail') onError()
      else if (list !== 'never') cb(list)
      return () => undefined
    }),
  } satisfies EarningsStore & { push: (l: EarningBooking[]) => void }
  return store
}

function setup(store: EarningsStore, path = '/owner/earnings') {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  render(
    <AuthBackendContext.Provider value={signedInOwner()}>
      <EarningsStoreContext.Provider value={store}>
        <RouterProvider router={router} />
      </EarningsStoreContext.Provider>
    </AuthBackendContext.Provider>,
  )
  return router
}

const period = (name: RegExp) => screen.getByRole('button', { name })

describe('earnings screen', () => {
  it("AC-1: on opening she sees today's, this week's and this month's totals, plus top services by revenue", async () => {
    const store = memoryStore()
    setup(store)
    expect(await screen.findByRole('heading', { name: 'Earnings', level: 1 })).toBeInTheDocument()
    // From the earlier of Monday 21 Dec and 1 Dec.
    expect(store.watch).toHaveBeenCalledWith('2026-12-01', expect.any(Function), expect.any(Function))
    expect(await screen.findByRole('button', { name: /^Today/ })).toHaveAccessibleName('Today ₹900')
    expect(period(/^This week/)).toHaveAccessibleName('This week ₹1,550')
    expect(period(/^This month/)).toHaveAccessibleName('This month ₹3,050')
    // Month is chosen at first, as in the prototype.
    expect(period(/^This month/)).toHaveAttribute('aria-pressed', 'true')
    const detail = screen.getByRole('region', { name: /December/ })
    expect(within(detail).getByText('3 visits · 1 no-show')).toBeInTheDocument()
    const top = within(detail).getByRole('list', { name: 'Top services by revenue' })
    expect(
      within(top)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['Fruit facial₹2,400 · 79%', 'Waxing₹500 · 16%', 'Threading₹150 · 5%'])
    expect(
      screen.getByText('Money is paid at the parlour; this is a record, not a payment system.'),
    ).toBeVisible()
    expect(await axeViolations(document.body, { page: true })).toEqual([])
  })

  it('AC-1: choosing a period shows its own visits and top services', async () => {
    setup(memoryStore())
    await userEvent.click(await screen.findByRole('button', { name: /^This week/ }))
    expect(period(/^This week/)).toHaveAttribute('aria-pressed', 'true')
    expect(period(/^This month/)).toHaveAttribute('aria-pressed', 'false')
    const detail = screen.getByRole('region', { name: /This week/ })
    expect(within(detail).getByText('2 visits · 1 no-show')).toBeInTheDocument()
    await userEvent.click(period(/^Today/))
    const today = screen.getByRole('region', { name: /Today/ })
    expect(within(today).getByText('1 visit · 0 no-shows')).toBeInTheDocument()
    expect(within(today).getByText('Fruit facial')).toBeInTheDocument()
  })

  it('V-1: cancelled and no-show bookings never add to the totals', async () => {
    setup(memoryStore())
    // ₹3,000 cancelled today and ₹4,000 no-show this week are left out.
    expect(await screen.findByRole('button', { name: 'Today ₹900' })).toBeInTheDocument()
    expect(screen.queryByText('Hair spa')).not.toBeInTheDocument()
    expect(screen.queryByText('Bridal')).not.toBeInTheDocument()
  })

  it('a period with no completed visits says so, with ₹0 and no bars', async () => {
    setup(memoryStore([done('2026-12-05', 1500, [['Fruit facial', 1500]])]))
    await userEvent.click(await screen.findByRole('button', { name: 'Today ₹0' }))
    expect(screen.getByText('No completed visits yet today.')).toBeInTheDocument()
    expect(screen.queryByRole('list', { name: 'Top services by revenue' })).not.toBeInTheDocument()
  })

  it('shows loading first, and a load error offers Try again', async () => {
    const never = memoryStore('never')
    setup(never)
    expect(await screen.findByRole('status', { name: 'Loading earnings' })).toBeInTheDocument()
    never.push(BOOKINGS)
    expect(await screen.findByRole('button', { name: 'Today ₹900' })).toBeInTheDocument()
  })

  it('a load error offers Try again, which reads again', async () => {
    const store = memoryStore('fail')
    setup(store)
    expect(await screen.findByText("Couldn't load earnings.")).toBeInTheDocument()
    store.watch.mockImplementation((_from: string, cb: (l: EarningBooking[]) => void) => {
      cb(BOOKINGS)
      return () => undefined
    })
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('button', { name: 'Today ₹900' })).toBeInTheDocument()
  })

  it('the Settings hub opens Earnings, and Back returns there', async () => {
    setup(memoryStore(), '/owner/settings')
    await userEvent.click(await screen.findByRole('link', { name: /^Earnings/ }))
    expect(await screen.findByRole('heading', { name: 'Earnings', level: 1 })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('link', { name: 'Back to settings' }))
    expect(await screen.findByRole('heading', { name: 'Settings', level: 1 })).toBeInTheDocument()
  })

  it('works by keyboard alone: Tab reaches Back and each period, Enter and Space choose one', async () => {
    setup(memoryStore())
    const today = await screen.findByRole('button', { name: /^Today/ })
    const back = screen.getByRole('link', { name: 'Back to settings' })
    back.focus()
    await userEvent.tab()
    expect(today).toHaveFocus()
    await userEvent.keyboard('{Enter}')
    expect(today).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('region', { name: /^Today/ })).toBeInTheDocument()
    await userEvent.tab()
    expect(period(/^This week/)).toHaveFocus()
    await userEvent.keyboard(' ')
    expect(period(/^This week/)).toHaveAttribute('aria-pressed', 'true')
    expect(today).toHaveAttribute('aria-pressed', 'false')
    await userEvent.tab()
    expect(period(/^This month/)).toHaveFocus()
  })
})
