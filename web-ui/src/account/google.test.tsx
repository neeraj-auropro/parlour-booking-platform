import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { routes } from '../app/routes'
import { AuthBackendContext } from '../auth/backend'
import { CustomerStoreContext, type CustomerStore } from '../booking/customerStore'
import { axeViolations } from '../test/axe'
import { fakeAuth, type FakeAuth } from '../test/fakeAuth'

function setupExisting(path: string) {
  const r = setup(path, { guest: true, saved: { name: 'Priya', phone: '9876543210', guest: true } })
  r.auth.signInWithGoogle = vi.fn(() =>
    Promise.reject(Object.assign(new Error('exists'), { code: 'auth/credential-already-in-use' })),
  )
  return r
}

function setup(
  path: string,
  opts: { guest?: boolean; saved?: Awaited<ReturnType<CustomerStore['loadDetails']>> } = {},
) {
  const auth = fakeAuth()
  auth.emit(opts.guest ? { uid: 'guest-1', email: null, isAnonymous: true } : null)
  const store: CustomerStore = {
    saveDetails: vi.fn(() => Promise.resolve()),
    loadDetails: vi.fn(() => Promise.resolve(opts.saved ?? null)),
  }
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  render(
    <AuthBackendContext.Provider value={auth}>
      <CustomerStoreContext.Provider value={store}>
        <RouterProvider router={router} />
      </CustomerStoreContext.Provider>
    </AuthBackendContext.Provider>,
  )
  return { auth, store, router }
}

function popupClosed(auth: FakeAuth) {
  auth.signInWithGoogle = vi.fn(() =>
    Promise.reject(Object.assign(new Error('closed'), { code: 'auth/popup-closed-by-user' })),
  )
}

describe('sign in with Google', () => {
  it('AC-1: Continue with Google on the Me tab signs her in and greets her by her profile name', async () => {
    const { auth } = setup('/me')
    expect(await screen.findByRole('heading', { name: 'Rebook in two taps' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Continue as guest' })).toHaveAttribute('href', '/menu')
    expect(await axeViolations(document.body, { page: true })).toEqual([])
    await userEvent.setup().click(screen.getByRole('button', { name: 'Continue with Google' }))
    expect(auth.signInWithGoogle).toHaveBeenCalledTimes(1)
    expect(await screen.findByText('Signed in as Priya Sharma')).toBeInTheDocument()
  })

  it('AC-1: on Your details, signing in with Google fills her name from her profile', async () => {
    setup('/book/details')
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Or sign in with Google' }))
    await waitFor(() => {
      expect(screen.getByLabelText('Name')).toHaveValue('Priya Sharma')
    })
  })

  it('AC-1: a name she already typed is not overwritten', async () => {
    setup('/book/details')
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText('Name'), 'Priya S')
    await user.click(screen.getByRole('button', { name: 'Or sign in with Google' }))
    await screen.findByRole('status')
    expect(screen.getByLabelText('Name')).toHaveValue('Priya S')
  })

  it('AC-2: a guest who signs in on the same phone confirms her number; her earlier guest bookings stay hers', async () => {
    const { auth, store } = setup('/me', {
      guest: true,
      saved: { name: 'Priya', phone: '9876543210', guest: true },
    })
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Continue with Google' }))
    expect(await screen.findByText('Is 98765 43210 your WhatsApp number?')).toBeInTheDocument()
    expect(screen.queryByText(/arrives with/)).not.toBeInTheDocument() // no developer placeholder
    await user.click(screen.getByRole('button', { name: 'Yes, it’s mine' }))
    expect(store.saveDetails).toHaveBeenCalledWith('guest-1', {
      name: 'Priya',
      phone: '9876543210',
      guest: false,
    })
    expect(await screen.findByText('Your earlier bookings are in your account.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Profile' })).toBeInTheDocument() // the screen knows she is signed in
    // Same account: the guest session was upgraded, not replaced.
    expect(auth.signInWithGoogle).toHaveBeenCalledTimes(1)
  })

  it('AC-2: if she says the number is not hers, nothing is saved', async () => {
    const { store } = setup('/me', {
      guest: true,
      saved: { name: 'Priya', phone: '9876543210', guest: true },
    })
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Continue with Google' }))
    await user.click(await screen.findByRole('button', { name: 'Not my number' }))
    expect(store.saveDetails).not.toHaveBeenCalled()
    expect(screen.queryByText('Is 98765 43210 your WhatsApp number?')).not.toBeInTheDocument()
  })

  it('AC-2: guest bookings are never linked by phone number alone (no prompt when the guest session was not upgraded)', async () => {
    const { auth, store } = setup('/me', { saved: { name: 'Priya', phone: '9876543210', guest: true } })
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Continue with Google' }))
    expect(await screen.findByText('Signed in as Priya Sharma')).toBeInTheDocument()
    expect(auth.signInWithGoogle).toHaveBeenCalledTimes(1)
    expect(screen.queryByText(/your WhatsApp number\?/)).not.toBeInTheDocument()
    expect(store.saveDetails).not.toHaveBeenCalled()
  })

  it('AC-2: if her Google account already exists, she is warned that this phone’s guest bookings will not move, and can stay as a guest', async () => {
    const { auth } = setupExisting('/me')
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Continue with Google' }))
    expect(await screen.findByText(/This Google account is already set up/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Stay as guest' }))
    expect(auth.continueWithExistingGoogle).not.toHaveBeenCalled()
    expect(screen.queryByText(/This Google account is already set up/)).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Rebook in two taps' })).toBeInTheDocument()
  })

  it('AC-2: choosing Sign in anyway switches to her existing Google account without linking anything', async () => {
    const { auth, store } = setupExisting('/me')
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Continue with Google' }))
    await user.click(await screen.findByRole('button', { name: 'Sign in anyway' }))
    expect(auth.continueWithExistingGoogle).toHaveBeenCalledTimes(1)
    expect(await screen.findByText('Signed in as Priya Sharma')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Profile' })).toBeInTheDocument()
    expect(screen.queryByText(/your WhatsApp number\?/)).not.toBeInTheDocument()
    expect(store.saveDetails).not.toHaveBeenCalled()
  })

  it('AC-1: after linking on Your details she is saved as an account (guest: false) and the Google button goes away', async () => {
    const { store } = setup('/book/details', { guest: true })
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Or sign in with Google' }))
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Or sign in with Google' })).not.toBeInTheDocument()
    })
    await user.type(screen.getByLabelText('Phone (WhatsApp)'), '98765 43210')
    await user.click(screen.getByRole('button', { name: 'Review booking' }))
    await waitFor(() => {
      expect(store.saveDetails).toHaveBeenCalledWith('guest-1', {
        name: 'Priya Sharma',
        phone: '9876543210',
        guest: false,
      })
    })
  })

  it('AC-2: the confirm-number question takes focus so a screen reader reads it, and has no accessibility violations', async () => {
    setup('/me', { guest: true, saved: { name: 'Priya', phone: '9876543210', guest: true } })
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Continue with Google' }))
    const question = await screen.findByText('Is 98765 43210 your WhatsApp number?')
    expect(question).toHaveFocus()
    expect(await axeViolations(document.body, { page: true })).toEqual([])
  })

  it('a Google email already used with a password gets its own message, not a connection error', async () => {
    const { auth } = setup('/me')
    auth.signInWithGoogle = vi.fn(() =>
      Promise.reject(
        Object.assign(new Error('x'), { code: 'auth/account-exists-with-different-credential' }),
      ),
    )
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Continue with Google' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This email already signs in with a password, so Google sign-in can’t be used for it.',
    )
  })

  it('V-1: closing the Google pop-up returns to the same step without losing what she entered', async () => {
    const { auth, router } = setup('/book/details')
    popupClosed(auth)
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText('Name'), 'Sneha')
    await user.type(screen.getByLabelText('Phone (WhatsApp)'), '98765 43210')
    await user.type(screen.getByLabelText('Note for the parlour (optional)'), 'sensitive skin')
    await user.click(screen.getByRole('button', { name: 'Or sign in with Google' }))
    expect(await screen.findByRole('status')).toHaveTextContent('Sign-in was cancelled.')
    expect(router.state.location.pathname).toBe('/book/details')
    expect(screen.getByRole('heading', { name: 'Your details' })).toBeInTheDocument()
    expect(screen.getByLabelText('Name')).toHaveValue('Sneha')
    expect(screen.getByLabelText('Phone (WhatsApp)')).toHaveValue('98765 43210')
    expect(screen.getByLabelText('Note for the parlour (optional)')).toHaveValue('sensitive skin')
  })

  it('a failed Google sign-in (not a closed pop-up) says so plainly', async () => {
    const { auth } = setup('/me')
    auth.signInWithGoogle = vi.fn(() =>
      Promise.reject(Object.assign(new Error('x'), { code: 'auth/network-request-failed' })),
    )
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Continue with Google' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "Couldn't sign in. Check your connection and try again.",
    )
  })
})
