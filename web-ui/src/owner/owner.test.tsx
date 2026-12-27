import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { routes } from '../app/routes'
import { AuthBackendContext, type AuthBackend } from '../auth/backend'
import { fakeAuth as fakeBackend } from '../test/fakeAuth'
import { axeViolations } from '../test/axe'
import { QuietOwnerToday } from '../test/ownerToday'

function renderAt(path: string, backend: AuthBackend) {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  render(
    <AuthBackendContext.Provider value={backend}>
      <QuietOwnerToday>
        <RouterProvider router={router} />
      </QuietOwnerToday>
    </AuthBackendContext.Provider>,
  )
  return router
}

async function signInWith(email: string, password: string) {
  const user = userEvent.setup()
  await user.type(await screen.findByLabelText('Email'), email)
  await user.type(screen.getByLabelText('Password'), password)
  await user.click(screen.getByRole('button', { name: 'Sign in' }))
}

describe('owner sign-in', () => {
  it('AC-1: the owner signs in with email and password and the admin dashboard opens', async () => {
    const backend = fakeBackend()
    renderAt('/owner', backend)
    backend.emit(null)
    expect(await screen.findByRole('heading', { name: 'Welcome back' })).toBeInTheDocument()
    expect(screen.getByText("Only the owner's account can open this area.")).toBeInTheDocument()
    expect(await axeViolations(document.body, { page: true })).toEqual([])
    await signInWith('owner@parlour.test', 'owner-demo-only')
    expect(backend.signIn).toHaveBeenCalledWith('owner@parlour.test', 'owner-demo-only')
    expect(await screen.findByRole('heading', { name: /^Today · /, level: 1 })).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: 'Owner' })).toBeInTheDocument()
  })

  it('AC-1: while auth is resolving a loading state shows, never the dashboard', async () => {
    renderAt('/owner', fakeBackend()) // the backend never reports a user
    // first the route's fallback skeleton, then the gate's own; either way, a loading state
    await waitFor(() => {
      expect(screen.getAllByLabelText('Loading').length).toBeGreaterThan(0)
    })
    await new Promise((r) => setTimeout(r, 200))
    expect(screen.getAllByLabelText('Loading').length).toBeGreaterThan(0)
    expect(screen.queryByRole('heading', { name: /^Today · /, level: 1 })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Welcome back' })).not.toBeInTheDocument()
  })

  it('AC-2: any other signed-in account opening an admin page sees the customer home and no admin page renders', async () => {
    const backend = fakeBackend({ owner: 'owner', priya: 'customer' })
    renderAt('/owner/requests', backend)
    backend.emit({ uid: 'priya', email: 'priya@example.com' })
    expect(await screen.findByRole('link', { name: 'Book now' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Requests' })).not.toBeInTheDocument()
    expect(screen.queryByRole('navigation', { name: 'Owner' })).not.toBeInTheDocument()
  })

  for (const role of [null, 'customer', 'Owner', 'admin']) {
    it(`V-1: a session without the owner role in the database is not the owner (role ${String(role)})`, async () => {
      const backend = fakeBackend({ someone: role })
      renderAt('/owner', backend)
      backend.emit({ uid: 'someone', email: 'someone@example.com' })
      expect(await screen.findByRole('link', { name: 'Book now' })).toBeInTheDocument()
      expect(backend.role).toHaveBeenCalledWith('someone')
      expect(screen.queryByRole('heading', { name: /^Today · /, level: 1 })).not.toBeInTheDocument()
    })
  }

  for (const code of [
    'auth/invalid-credential',
    'auth/invalid-login-credentials',
    'auth/wrong-password',
    'auth/user-not-found',
    'auth/invalid-email',
  ]) {
    it(`V-2: a wrong password and an unknown email show the same plain message (${code})`, async () => {
      const backend = fakeBackend()
      backend.signIn = vi.fn(() => Promise.reject(Object.assign(new Error(code), { code })))
      renderAt('/owner', backend)
      backend.emit(null)
      await signInWith('nobody@parlour.test', 'wrong-password')
      const alert = await screen.findByRole('alert')
      expect(alert).toHaveTextContent('Email or password is incorrect.')
      expect(alert.textContent).not.toContain('nobody@parlour.test')
      expect(alert.textContent).not.toMatch(/exist|not found|no account|registered/i)
    })
  }

  it('V-2: other sign-in failures get their own plain message', async () => {
    const backend = fakeBackend()
    const codes: [string, string][] = [
      ['auth/network-request-failed', "Couldn't sign in. Check your connection and try again."],
      ['auth/too-many-requests', 'Too many attempts. Please wait a minute and try again.'],
    ]
    renderAt('/owner', backend)
    backend.emit(null)
    for (const [code, message] of codes) {
      backend.signIn = vi.fn(() => Promise.reject(Object.assign(new Error(code), { code })))
      await signInWith('owner@parlour.test', 'x')
      await waitFor(() => {
        expect(screen.getByRole('alert')).toHaveTextContent(message)
      })
      await userEvent.setup().clear(screen.getByLabelText('Email'))
      await userEvent.setup().clear(screen.getByLabelText('Password'))
    }
  })
  it('AC-2: an anonymous guest session (D-008) is not an account — the owner still gets the sign-in screen', async () => {
    const backend = fakeBackend()
    renderAt('/owner', backend)
    backend.emit({ uid: 'anon-123', email: null, isAnonymous: true })
    expect(await screen.findByRole('heading', { name: 'Welcome back' })).toBeInTheDocument()
    expect(backend.role).not.toHaveBeenCalled()
  })

  it('V-1: if the role cannot be read, an error with Try again shows — never the dashboard, never a silent redirect', async () => {
    const backend = fakeBackend()
    let fail = true
    backend.role = vi.fn((uid: string) =>
      fail ? Promise.reject(new Error('offline')) : Promise.resolve(uid === 'owner' ? 'owner' : null),
    )
    renderAt('/owner', backend)
    backend.emit({ uid: 'owner', email: 'owner@parlour.test' })
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't check your account.")
    expect(screen.queryByRole('heading', { name: /^Today · /, level: 1 })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Book now' })).not.toBeInTheDocument()
    fail = false
    await userEvent.setup().click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('heading', { name: /^Today · /, level: 1 })).toBeInTheDocument()
  })

  it('V-2: submitting empty fields asks for them without calling sign-in', async () => {
    const backend = fakeBackend()
    renderAt('/owner', backend)
    backend.emit(null)
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Sign in' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Enter your email and password.')
    expect(backend.signIn).not.toHaveBeenCalled()
  })
})
