import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as reload from '../app/reload'
import { routes } from '../app/routes'
import { AuthBackendContext } from '../auth/backend'
import { fakeAuth, signedInOwner, type FakeAuth } from '../test/fakeAuth'
import { QuietOwnerToday } from '../test/ownerToday'

afterEach(() => {
  vi.restoreAllMocks()
})

function renderAt(path: string, auth: FakeAuth) {
  const router = createMemoryRouter(routes, { initialEntries: ['/owner', path] })
  render(
    <AuthBackendContext.Provider value={auth}>
      <QuietOwnerToday>
        <RouterProvider router={router} />
      </QuietOwnerToday>
    </AuthBackendContext.Provider>,
  )
  return router
}

describe('owner sign-out', () => {
  it('AC-1: signing out ends the session and Back does not reopen admin pages', async () => {
    const replaced = vi.spyOn(reload, 'replaceLocation').mockImplementation(() => undefined)
    const auth = signedInOwner()
    const router = renderAt('/owner/settings', auth)
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Sign out' }))
    expect(auth.signOut).toHaveBeenCalledTimes(1)
    expect(replaced).toHaveBeenCalledWith('/owner')
    expect(await screen.findByRole('heading', { name: 'Welcome back' })).toBeInTheDocument()
    await router.navigate(-1)
    expect(await screen.findByRole('heading', { name: 'Welcome back' })).toBeInTheDocument()
    expect(screen.queryByRole('navigation', { name: 'Owner' })).not.toBeInTheDocument()
  })

  it('V-1: cached admin data is cleared from the device on sign-out, before leaving the page', async () => {
    const order: string[] = []
    vi.spyOn(reload, 'replaceLocation').mockImplementation(() => order.push('navigate'))
    const auth = signedInOwner()
    auth.signOut = vi.fn(() => {
      order.push('signOut')
      auth.emit(null)
      return Promise.resolve()
    })
    auth.clearLocalData = vi.fn(() => {
      order.push('clear')
      return Promise.resolve()
    })
    renderAt('/owner/settings', auth)
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Sign out' }))
    await waitFor(() => {
      expect(order).toEqual(['signOut', 'clear', 'navigate'])
    })
  })

  it('AC-2: sign out everywhere asks to confirm, moves the session cut-off, and signs this phone out too', async () => {
    vi.spyOn(reload, 'replaceLocation').mockImplementation(() => undefined)
    const auth = signedInOwner()
    renderAt('/owner/settings', auth)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Sign out everywhere' }))
    expect(screen.getByRole('dialog', { name: 'Sign out on all devices?' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Yes, sign out everywhere' }))
    expect(auth.signOutEverywhere).toHaveBeenCalledTimes(1)
    expect(auth.signOut).toHaveBeenCalled()
    expect(auth.clearLocalData).toHaveBeenCalled()
    // Same target as the listener's, so the double sign-out on this phone cannot race to two URLs.
    await waitFor(() => {
      expect(reload.replaceLocation).toHaveBeenCalledWith('/owner?signedout=all')
    })
    expect(reload.replaceLocation).not.toHaveBeenCalledWith('/owner')
  })

  it('AC-2: offline, sign out everywhere shows an error, signs nobody out and offers a reload', async () => {
    const replaced = vi.spyOn(reload, 'replaceLocation').mockImplementation(() => undefined)
    const reloaded = vi.spyOn(reload, 'reloadPage').mockImplementation(() => undefined)
    const auth = signedInOwner()
    auth.signOutEverywhere = vi.fn(() => Promise.reject(new Error('timeout')))
    renderAt('/owner/settings', auth)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Sign out everywhere' }))
    await user.click(screen.getByRole('button', { name: 'Yes, sign out everywhere' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "Couldn't reach the server, so no device was signed out. Check your connection and try again.",
    )
    expect(auth.signOut).not.toHaveBeenCalled()
    expect(replaced).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Reload and try again' }))
    expect(reloaded).toHaveBeenCalled()
  })

  it('AC-2: when another device signs out everywhere, this phone signs out at once, clears data and says why', async () => {
    const replaced = vi.spyOn(reload, 'replaceLocation').mockImplementation(() => undefined)
    const auth = signedInOwner()
    renderAt('/owner', auth)
    expect(await screen.findByRole('heading', { name: /^Today · /, level: 1 })).toBeInTheDocument()
    // The listener starts in an effect; on a slow (cold) run it can land just after the heading.
    await waitFor(() => {
      expect(auth.watchSessionCutoff).toHaveBeenCalledWith('owner', expect.any(Function))
    })
    auth.revokeSessions()
    expect(await screen.findByText('You were signed out on all devices.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Welcome back' })).toBeInTheDocument()
    expect(auth.signOut).toHaveBeenCalled()
    await waitFor(() => {
      expect(replaced).toHaveBeenCalledWith('/owner?signedout=all')
    })
    expect(auth.clearLocalData).toHaveBeenCalled()
  })

  it('AC-2: after the reload the sign-in screen still says why', async () => {
    const auth = fakeAuth()
    auth.emit(null)
    renderAt('/owner?signedout=all', auth)
    expect(await screen.findByText('You were signed out on all devices.')).toBeInTheDocument()
  })

  it('a failed sign-out keeps the owner on the page with a message', async () => {
    const replaced = vi.spyOn(reload, 'replaceLocation').mockImplementation(() => undefined)
    const auth = signedInOwner()
    auth.signOut = vi.fn(() => Promise.reject(new Error('offline')))
    renderAt('/owner/settings', auth)
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Sign out' }))
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't sign out. Try again.")
    expect(replaced).not.toHaveBeenCalled()
  })
})
