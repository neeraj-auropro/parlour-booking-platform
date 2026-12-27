import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider, type RouteObject } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AuthBackendContext } from '../auth/backend'
import { axeViolations } from '../test/axe'
import { signedInOwner } from '../test/fakeAuth'
import { AppErrorBoundary } from './AppErrorBoundary'
import { CustomerLayout } from './CustomerLayout'
import { ErrorScreen } from './ErrorScreen'
import * as log from './log'
import * as reload from './reload'
import { routes } from './routes'
import { QuietOwnerToday } from '../test/ownerToday'

afterEach(() => {
  vi.restoreAllMocks()
})

function renderAt(path: string, table: RouteObject[] = routes) {
  const router = createMemoryRouter(table, { initialEntries: [path] })
  // owner pages sit behind the owner gate (ACC-001): render them as the signed-in owner
  render(
    <AuthBackendContext.Provider value={signedInOwner()}>
      <QuietOwnerToday>
        <RouterProvider router={router} />
      </QuietOwnerToday>
    </AuthBackendContext.Provider>,
  )
  return router
}

describe('app shell', () => {
  for (const [path, home] of [
    ['/no-such-page', 'Home'],
    ['/owner/no-such-page', 'Today'],
  ]) {
    it(`AC-1: an unknown URL shows a friendly not-found page that leads home (${path})`, async () => {
      const user = userEvent.setup()
      renderAt(path)
      expect(await screen.findByRole('heading', { name: "This page isn't here" })).toBeInTheDocument()
      expect(await axeViolations(document.body, { page: true })).toEqual([])
      await user.click(screen.getByRole('link', { name: 'Go home' }))
      // the customer home (CX-001) always has Book now; the owner home is Today
      expect(
        await (home === 'Home'
          ? screen.findByRole('link', { name: 'Book now' })
          : screen.findByRole('heading', { name: new RegExp(`^${home}`) })),
      ).toBeInTheDocument()
    })
  }

  it('AC-2: when a lazy chunk cannot be loaded (new deploy), Try again reloads the page', async () => {
    vi.spyOn(log, 'logError').mockImplementation(() => undefined)
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const reloaded = vi.spyOn(reload, 'reloadPage').mockImplementation(() => undefined)
    const table: RouteObject[] = [
      {
        path: '/owner',
        errorElement: <ErrorScreen />,
        lazy: () =>
          Promise.reject(new TypeError('Failed to fetch dynamically imported module: /assets/Old-abc.js')),
      },
    ]
    const user = userEvent.setup()
    renderAt('/owner', table)
    expect(await screen.findByRole('alert')).toHaveTextContent(/something went wrong/i)
    expect(screen.getByRole('link', { name: 'Go home' })).toHaveAttribute('href', '/owner')
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(reloaded).toHaveBeenCalledTimes(1)
  })

  it('AC-2: a component that throws shows the error screen with Try again, and the error is logged', async () => {
    const logged = vi.spyOn(log, 'logError').mockImplementation(() => undefined)
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    // Fails until the test "fixes" it (React itself retries a failed render once, so failing only
    // on the first call would hide the error screen).
    let broken = true
    function Flaky() {
      if (broken) throw new Error('Firestore unavailable')
      return <h1>Loaded fine</h1>
    }
    const table: RouteObject[] = [
      {
        path: '/',
        element: <CustomerLayout />,
        errorElement: <ErrorScreen />,
        children: [{ index: true, element: <Flaky /> }],
      },
    ]
    const user = userEvent.setup()
    renderAt('/', table)
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(/something went wrong/i)
    expect(logged).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'Firestore unavailable' }),
      expect.anything(),
    )
    broken = false
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('heading', { name: 'Loaded fine' })).toBeInTheDocument()
  })

  it('AC-2: an error outside the routes is caught by the app boundary, explained and logged', () => {
    const logged = vi.spyOn(log, 'logError').mockImplementation(() => undefined)
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    function Boom(): never {
      throw new Error('boom')
    }
    render(
      <AppErrorBoundary>
        <Boom />
      </AppErrorBoundary>,
    )
    expect(screen.getByRole('alert')).toHaveTextContent(/something went wrong/i)
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
    expect(logged).toHaveBeenCalledWith(expect.objectContaining({ message: 'boom' }), expect.anything())
  })

  it('customer layout has the prototype tab bar with the current tab marked', async () => {
    // My bookings (CX-010): with no Firebase in unit tests it shows its error state; this checks the tab bar.
    renderAt('/bookings')
    const nav = await screen.findByRole('navigation', { name: 'Main' })
    for (const name of ['Home', 'Services', 'Bookings', 'Me'])
      expect(nav).toContainElement(screen.getByRole('link', { name }))
    expect(screen.getByRole('link', { name: 'Bookings' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('main')).toBeInTheDocument()
    expect(await axeViolations(document.body, { page: true })).toEqual([])
  })

  it('owner layout loads lazily with its own tab bar', async () => {
    renderAt('/owner/settings') // a page that needs no data (Requests and Calendar load Firebase: BKG-006, ADM-002)
    const nav = await screen.findByRole('navigation', { name: 'Owner' })
    for (const name of ['Today', 'Requests', 'Calendar', 'Settings'])
      expect(nav).toContainElement(screen.getByRole('link', { name }))
    expect(screen.getByRole('link', { name: 'Settings' })).toHaveAttribute('aria-current', 'page')
    expect(await axeViolations(document.body, { page: true })).toEqual([])
  })
})
