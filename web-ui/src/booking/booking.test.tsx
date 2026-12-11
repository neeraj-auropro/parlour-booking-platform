import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { routes } from '../app/routes'
import { AuthBackendContext } from '../auth/backend'
import { axeViolations } from '../test/axe'
import { fakeAuth } from '../test/fakeAuth'
import { CustomerStoreContext, type CustomerStore } from './customerStore'

function setup(
  store: CustomerStore = {
    saveDetails: vi.fn(() => Promise.resolve()),
    loadDetails: vi.fn(() => Promise.resolve(null)),
  },
) {
  const auth = fakeAuth()
  auth.emit(null) // a visitor with no account
  const router = createMemoryRouter(routes, { initialEntries: ['/book/details'] })
  render(
    <AuthBackendContext.Provider value={auth}>
      <CustomerStoreContext.Provider value={store}>
        <RouterProvider router={router} />
      </CustomerStoreContext.Provider>
    </AuthBackendContext.Provider>,
  )
  return { auth, store, router }
}

async function fill(name: string, phone: string) {
  const user = userEvent.setup()
  if (name) await user.type(await screen.findByLabelText('Name'), name)
  if (phone) await user.type(await screen.findByLabelText('Phone (WhatsApp)'), phone)
  await user.click(screen.getByRole('button', { name: 'Review booking' }))
}

describe('guest details', () => {
  it('AC-1: a visitor enters a name and a 10-digit mobile number and continues; she is signed in as a guest and her details are saved', async () => {
    const { auth, store, router } = setup()
    expect(await screen.findByRole('heading', { name: 'Your details' })).toBeInTheDocument()
    expect(screen.getByText(/No account needed/)).toBeInTheDocument()
    expect(await axeViolations(document.body, { page: true })).toEqual([])
    await fill('Sneha', '98765 43210')
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/book/confirm')
    })
    expect(auth.signInGuest).toHaveBeenCalledTimes(1)
    expect(store.saveDetails).toHaveBeenCalledWith('guest-new', {
      name: 'Sneha',
      phone: '9876543210',
      guest: true,
    })
    expect(router.state.location.pathname).toBe('/book/confirm')
  })

  it('AC-1: an existing session is reused instead of signing in again', async () => {
    const { auth, store, router } = setup()
    auth.emit({ uid: 'guest-1', email: null, isAnonymous: true })
    await fill('Sneha', '9876543210')
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/book/confirm')
    })
    expect(auth.signInGuest).not.toHaveBeenCalled()
    expect(store.saveDetails).toHaveBeenCalledWith('guest-1', {
      name: 'Sneha',
      phone: '9876543210',
      guest: true,
    })
  })

  for (const [phone, message] of [
    ['98765', 'Enter a 10-digit mobile number.'],
    ['5876543210', 'Mobile numbers start with 6, 7, 8 or 9.'],
    ['', 'Enter a 10-digit mobile number.'],
  ]) {
    it(`AC-2: an invalid phone number is explained exactly and the booking does not proceed ("${phone}")`, async () => {
      const { auth, store, router } = setup()
      await fill('Sneha', phone)
      const field = await screen.findByLabelText('Phone (WhatsApp)')
      expect(field).toHaveAttribute('aria-invalid', 'true')
      expect(field).toHaveAccessibleDescription(message)
      expect(auth.signInGuest).not.toHaveBeenCalled()
      expect(store.saveDetails).not.toHaveBeenCalled()
      expect(router.state.location.pathname).toBe('/book/details')
    })
  }

  it('AC-2: a missing name is explained and the booking does not proceed', async () => {
    const { store } = setup()
    await fill('', '9876543210')
    expect(await screen.findByLabelText('Name')).toHaveAccessibleDescription('Enter your name.')
    expect(store.saveDetails).not.toHaveBeenCalled()
  })

  it('AC-1: if saving fails, a plain message shows and she stays on the step', async () => {
    const store = {
      saveDetails: vi.fn(() => Promise.reject(new Error('offline'))),
      loadDetails: vi.fn(() => Promise.resolve(null)),
    }
    const { router } = setup(store)
    await fill('Sneha', '9876543210')
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "Couldn't save your details. Check your connection and try again.",
    )
    expect(router.state.location.pathname).toBe('/book/details')
  })
  it('AC-1: a signed-in account is reused as it is — never replaced by an anonymous guest — and saved with guest: false', async () => {
    const { auth, store, router } = setup()
    auth.emit({ uid: 'priya-google', email: 'priya@example.com' })
    await fill('Priya', '9876543210')
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/book/confirm')
    })
    expect(auth.signInGuest).not.toHaveBeenCalled()
    expect(store.saveDetails).toHaveBeenCalledWith('priya-google', {
      name: 'Priya',
      phone: '9876543210',
      guest: false,
    })
  })

  it('AC-2: a name longer than 60 characters is explained before anything is saved', async () => {
    const { store } = setup()
    const user = userEvent.setup()
    const field = await screen.findByLabelText('Name')
    expect(field).toHaveAttribute('maxlength', '60')
    field.removeAttribute('maxlength') // e.g. pasted text on an old browser
    await user.type(field, 'x'.repeat(61))
    await user.type(screen.getByLabelText('Phone (WhatsApp)'), '9876543210')
    await user.click(screen.getByRole('button', { name: 'Review booking' }))
    expect(screen.getByLabelText('Name')).toHaveAccessibleDescription(
      'Keep your name to 60 characters or fewer.',
    )
    expect(store.saveDetails).not.toHaveBeenCalled()
  })

  it('AC-1: until the saved session is restored the button waits, so a fast tap cannot replace it', async () => {
    const auth = fakeAuth() // never reports a user
    const router = createMemoryRouter(routes, { initialEntries: ['/book/details'] })
    render(
      <AuthBackendContext.Provider value={auth}>
        <CustomerStoreContext.Provider
          value={{
            saveDetails: vi.fn(() => Promise.resolve()),
            loadDetails: vi.fn(() => Promise.resolve(null)),
          }}
        >
          <RouterProvider router={router} />
        </CustomerStoreContext.Provider>
      </AuthBackendContext.Provider>,
    )
    const button = await screen.findByRole('button', { name: /Review booking/ })
    expect(button).toHaveAttribute('aria-busy', 'true')
    await userEvent.setup().click(button)
    expect(auth.signInGuest).not.toHaveBeenCalled()
  })
})
