// NTF-002 AC-1 on screen: tapping an unread notification marks it read and opens its booking.
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { BellStoreContext, type BellData, type BellItem, type BellStore } from './bellStore'
import { NotificationsList } from './NotificationsList'

const item = (id: string, kind: BellItem['kind'], read: boolean): BellItem => ({
  id: `${id}_${kind}`,
  bookingId: id,
  kind,
  date: '2026-12-26',
  start: '16:30',
  at: new Date(),
  read,
})

function setup(markRead: BellStore['markRead']) {
  let push: ((d: BellData) => void) | undefined
  const store: BellStore = {
    watch(_bell, cb) {
      push = cb
      return () => undefined
    },
    markRead,
  }
  const router = createMemoryRouter([
    { path: '/', element: <NotificationsList bell="cust-1" audience="customer" /> },
    { path: '/booking/:id', element: <p>Customer booking page</p> },
  ])
  render(
    <BellStoreContext.Provider value={store}>
      <RouterProvider router={router} />
    </BellStoreContext.Provider>,
  )
  act(() => {
    push?.({ items: [item('b1', 'confirmed', false), item('b2', 'done', true)], unread: 1 })
  })
  return router
}

describe('NTF-002 mark read', () => {
  it('AC-1: tapping an unread notification marks it read and opens the related booking', async () => {
    const markRead = vi.fn(() => Promise.resolve())
    const router = setup(markRead)
    await userEvent.setup().click(screen.getByRole('link', { name: /Your booking is confirmed/ }))
    expect(markRead).toHaveBeenCalledExactlyOnceWith('cust-1', 'b1_confirmed')
    expect(router.state.location.pathname).toBe('/booking/b1')
    expect(screen.getByText('Customer booking page')).toBeInTheDocument()
  })

  it('AC-1: a notification already read just opens its booking (nothing written)', async () => {
    const markRead = vi.fn(() => Promise.resolve())
    const router = setup(markRead)
    await userEvent.setup().click(screen.getByRole('link', { name: /Thank you for visiting/ }))
    expect(markRead).not.toHaveBeenCalled()
    expect(router.state.location.pathname).toBe('/booking/b2')
  })

  it('AC-1: the booking opens even if marking read fails (offline, refused)', async () => {
    const markRead = vi.fn(() => Promise.reject(new Error('offline')))
    const router = setup(markRead)
    await userEvent.setup().click(screen.getByRole('link', { name: /Your booking is confirmed/ }))
    expect(markRead).toHaveBeenCalledOnce()
    expect(router.state.location.pathname).toBe('/booking/b1')
  })

  it('AC-1: by keyboard too — Enter on an unread item marks it read and opens it', async () => {
    const markRead = vi.fn(() => Promise.resolve())
    const router = setup(markRead)
    const user = userEvent.setup()
    await user.tab()
    expect(screen.getByRole('link', { name: /Your booking is confirmed/ })).toHaveFocus()
    await user.keyboard('{Enter}')
    expect(markRead).toHaveBeenCalledExactlyOnceWith('cust-1', 'b1_confirmed')
    expect(router.state.location.pathname).toBe('/booking/b1')
  })
})
