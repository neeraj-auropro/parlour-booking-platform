import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as reload from '../app/reload'
import { routes } from '../app/routes'
import { AuthBackendContext } from '../auth/backend'
import { CustomerStoreContext, type CustomerStore } from '../booking/customerStore'
import { axeViolations } from '../test/axe'
import { fakeAuth } from '../test/fakeAuth'

afterEach(() => {
  vi.restoreAllMocks()
})

function setup(path: string, saved: Awaited<ReturnType<CustomerStore['loadDetails']>> = null) {
  const auth = fakeAuth()
  auth.emit({ uid: 'priya-google', email: 'priya@example.com', name: 'Priya Sharma' })
  let stored = saved
  const store: CustomerStore = {
    saveDetails: vi.fn((_uid: string, d: { name: string; phone: string; guest: boolean }) => {
      stored = d
      return Promise.resolve()
    }),
    loadDetails: vi.fn(() => Promise.resolve(stored)),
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

describe('customer profile', () => {
  it('AC-1: she edits and saves her profile and the change shows everywhere her name appears, including the owner’s view', async () => {
    const { store, router } = setup('/me', { name: 'Priya', phone: '9876543210', guest: false })
    expect(await screen.findByRole('heading', { name: 'Profile' })).toBeInTheDocument()
    expect(await screen.findByLabelText('Name')).toHaveValue('Priya')
    expect(screen.getByLabelText('Phone (WhatsApp)')).toHaveValue('98765 43210')
    expect(screen.getByText('priya@example.com')).toBeInTheDocument()
    expect(await axeViolations(document.body, { page: true })).toEqual([])
    const user = userEvent.setup()
    await user.clear(screen.getByLabelText('Name'))
    await user.type(screen.getByLabelText('Name'), 'Priya Reddy')
    await user.clear(screen.getByLabelText('Phone (WhatsApp)'))
    await user.type(screen.getByLabelText('Phone (WhatsApp)'), '91234 56780')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByRole('status')).toHaveTextContent('Saved.')
    // One source of truth: customers/{uid} — which the owner's screens read too (C-017).
    expect(store.saveDetails).toHaveBeenCalledWith('priya-google', {
      name: 'Priya Reddy',
      phone: '9123456780',
      guest: false,
    })
    expect(screen.getByTestId('profile-name')).toHaveTextContent('Priya Reddy')
    // …and the booking step shows the new details.
    await router.navigate('/book/details')
    // The profile stays on screen until the lazy booking step has loaded: wait for that step first.
    expect(await screen.findByRole('heading', { name: 'Your details' })).toBeInTheDocument()
    await waitFor(() => {
      expect(screen.getByLabelText('Name')).toHaveValue('Priya Reddy')
      expect(screen.getByLabelText('Phone (WhatsApp)')).toHaveValue('91234 56780')
    })
  }, 20_000) // a long journey: edit, save, then the booking step

  it('AC-1: with nothing saved yet, her Google name is the starting point', async () => {
    setup('/me')
    expect(await screen.findByLabelText('Name')).toHaveValue('Priya Sharma')
    expect(screen.getByLabelText('Phone (WhatsApp)')).toHaveValue('')
  })

  it('AC-1: invalid details are explained and nothing is saved', async () => {
    const { store } = setup('/me', { name: 'Priya', phone: '9876543210', guest: false })
    const user = userEvent.setup()
    await user.clear(await screen.findByLabelText('Name'))
    await user.clear(screen.getByLabelText('Phone (WhatsApp)'))
    await user.type(screen.getByLabelText('Phone (WhatsApp)'), '12345')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(screen.getByLabelText('Name')).toHaveAccessibleDescription('Enter your name.')
    expect(screen.getByLabelText('Phone (WhatsApp)')).toHaveAccessibleDescription(
      'Enter a 10-digit mobile number.',
    )
    expect(store.saveDetails).not.toHaveBeenCalled()
  })

  it('AC-1: if saving fails she is told and her edits stay', async () => {
    const { store } = setup('/me', { name: 'Priya', phone: '9876543210', guest: false })
    store.saveDetails = vi.fn(() => Promise.reject(new Error('offline')))
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText('Name'), ' R')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "Couldn't save. Check your connection and try again.",
    )
    expect(screen.getByLabelText('Name')).toHaveValue('Priya R')
  })

  it('AC-1: if her saved details cannot be loaded, she sees an error with Try again — never a form that could overwrite them', async () => {
    const { store } = setup('/me', { name: 'Priya', phone: '9876543210', guest: false })
    store.loadDetails = vi.fn(() => Promise.reject(new Error('offline')))
    expect(await screen.findByText("Couldn't load your profile.")).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument()
    store.loadDetails = vi.fn(() => Promise.resolve({ name: 'Priya', phone: '9876543210', guest: false }))
    await userEvent.setup().click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByLabelText('Name')).toHaveValue('Priya')
  })

  it('V-1: a guest number she did not confirm is not offered as her account number', async () => {
    setup('/me', { name: 'Priya', phone: '9876543210', guest: true })
    expect(await screen.findByLabelText('Name')).toHaveValue('Priya')
    expect(screen.getByLabelText('Phone (WhatsApp)')).toHaveValue('')
  })

  it('AC-1: “Saved.” goes away once she edits again', async () => {
    setup('/me', { name: 'Priya', phone: '9876543210', guest: false })
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Save' }))
    expect(await screen.findByText('Saved.')).toBeInTheDocument()
    await user.type(screen.getByLabelText('Name'), 'x')
    expect(screen.queryByText('Saved.')).not.toBeInTheDocument()
  })

  it('she can sign out from her profile; cached data is cleared', async () => {
    const replaced = vi.spyOn(reload, 'replaceLocation').mockImplementation(() => undefined)
    const { auth } = setup('/me', { name: 'Priya', phone: '9876543210', guest: false })
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Sign out' }))
    await waitFor(() => {
      expect(replaced).toHaveBeenCalledWith('/me')
    })
    expect(auth.signOut).toHaveBeenCalled()
    expect(auth.clearLocalData).toHaveBeenCalled()
  })

  it('V-1: the profile saves only her own details — never a role or another field', async () => {
    const { store } = setup('/me', { name: 'Priya', phone: '9876543210', guest: false })
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Save' }))
    await waitFor(() => {
      expect(store.saveDetails).toHaveBeenCalledTimes(1)
    })
    const [uid, details] = vi.mocked(store.saveDetails).mock.calls[0]
    expect(uid).toBe('priya-google')
    expect(Object.keys(details).sort()).toEqual(['guest', 'name', 'phone'])
  })
})
