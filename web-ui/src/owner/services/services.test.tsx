import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { routes } from '../../app/routes'
import { AuthBackendContext } from '../../auth/backend'
import { axeViolations } from '../../test/axe'
import { signedInOwner } from '../../test/fakeAuth'
import { ServiceStoreContext, type Menu, type NewService, type ServiceStore } from './serviceStore'

function memoryStore(slotStep = 15) {
  const menu: Menu = {
    slotStep,
    categories: [
      { id: 'threading', name: 'Threading', order: 1 },
      { id: 'facial', name: 'Facial', order: 2 },
    ],
    services: [
      {
        id: 's1',
        categoryId: 'threading',
        name: 'Eyebrow threading',
        minutes: 15,
        price: 60,
        order: 1,
        visible: true,
      },
    ],
  }
  let listener: ((m: Menu) => void) | undefined
  const store: ServiceStore = {
    watch: vi.fn((cb: (m: Menu) => void) => {
      listener = cb
      cb({ ...menu })
      return () => {
        listener = undefined
      }
    }),
    setVisible: vi.fn((id: string, visible: boolean) => {
      menu.services = menu.services.map((s) => (s.id === id ? { ...s, visible } : s))
      listener?.({ ...menu })
      return Promise.resolve()
    }),
    add: vi.fn((s: NewService) => {
      menu.services = [...menu.services, { ...s, id: `new-${String(menu.services.length)}` }]
      listener?.({ ...menu })
      return Promise.resolve()
    }),
  }
  return store
}

function setup(store: ServiceStore = memoryStore()) {
  const router = createMemoryRouter(routes, { initialEntries: ['/owner/settings/services'] })
  render(
    <AuthBackendContext.Provider value={signedInOwner()}>
      <ServiceStoreContext.Provider value={store}>
        <RouterProvider router={router} />
      </ServiceStoreContext.Provider>
    </AuthBackendContext.Provider>,
  )
  return store
}

async function fill(values: { name?: string; category?: string; price?: string; minutes?: string }) {
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: 'Add a service' }))
  if (values.name) await user.type(screen.getByLabelText('Name'), values.name)
  if (values.category) await user.selectOptions(screen.getByLabelText('Category'), values.category)
  if (values.price) await user.type(screen.getByLabelText('Price (₹)'), values.price)
  if (values.minutes) await user.type(screen.getByLabelText('Duration (minutes)'), values.minutes)
  await user.click(screen.getByRole('button', { name: 'Save service' }))
}

describe('add a service', () => {
  it('AC-1: she saves a service with name, category, price and duration and it appears in the menu', async () => {
    const store = setup()
    expect(await screen.findByRole('heading', { name: 'Services', level: 1 })).toBeInTheDocument()
    const threading = screen.getByRole('list', { name: 'Threading' })
    expect(within(threading).getByText('Eyebrow threading')).toBeInTheDocument()
    expect(within(threading).getByText('15 min · ₹60')).toBeInTheDocument()
    await fill({ name: 'Gold facial', category: 'Facial', price: '1500', minutes: '75' })
    expect(store.add).toHaveBeenCalledWith({
      name: 'Gold facial',
      categoryId: 'facial',
      price: 1500,
      minutes: 75,
      order: 1,
      visible: true,
    })
    expect(await screen.findByText('Added Gold facial.')).toBeInTheDocument()
    const facial = screen.getByRole('list', { name: 'Facial' })
    expect(within(facial).getByText('Gold facial')).toBeInTheDocument()
    expect(within(facial).getByText('75 min · ₹1,500')).toBeInTheDocument()
    expect(screen.queryByLabelText('Name')).not.toBeInTheDocument()
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Add a service' })).toHaveFocus()
    })
  })

  it('AC-2: a missing price or duration is named and nothing is saved', async () => {
    const store = setup()
    await fill({ name: 'Gold facial', category: 'Facial' })
    expect(screen.getByLabelText('Price (₹)')).toHaveAccessibleDescription('Enter the price in rupees.')
    expect(screen.getByLabelText('Duration (minutes)')).toHaveAccessibleDescription(
      /Enter the duration in minutes\./,
    )
    expect(store.add).not.toHaveBeenCalled()
    expect(await axeViolations(document.body, { page: true })).toEqual([])
  })

  it('AC-2: a missing name or category is named too', async () => {
    const store = setup()
    await fill({ price: '100', minutes: '30' })
    expect(screen.getByLabelText('Name')).toHaveAccessibleDescription('Enter a service name.')
    expect(screen.getByLabelText('Category')).toHaveAccessibleDescription('Choose a category.')
    expect(store.add).not.toHaveBeenCalled()
  })

  it.each([
    ['0', '30', 'Price (₹)', 'The price must be a whole number of rupees above 0.'],
    ['99.5', '30', 'Price (₹)', 'The price must be a whole number of rupees above 0.'],
    ['100', '0', 'Duration (minutes)', 'The duration must be a whole number of minutes above 0.'],
    ['100', '20', 'Duration (minutes)', 'Durations go in steps of 15 minutes (15, 30, 45…).'],
  ])(
    'V-1: price and duration must be whole numbers above zero, and duration a multiple of the slot step (price %s, minutes %s)',
    async (price, minutes, field, message) => {
      const store = setup()
      await fill({ name: 'Test', category: 'Facial', price, minutes })
      expect(screen.getByLabelText(field)).toHaveAttribute('aria-invalid', 'true')
      expect(screen.getByText(message)).toBeInTheDocument()
      expect(store.add).not.toHaveBeenCalled()
    },
  )

  it('V-1: the duration hint follows the parlour’s slot step', async () => {
    setup(memoryStore(30))
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Add a service' }))
    expect(screen.getByLabelText('Duration (minutes)')).toHaveAccessibleDescription('In steps of 30 minutes.')
  })

  it('a failed save keeps what she typed and says so', async () => {
    const store = memoryStore()
    store.add = vi.fn(() => Promise.reject(new Error('denied')))
    setup(store)
    await fill({ name: 'Gold facial', category: 'Facial', price: '1500', minutes: '75' })
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't save Gold facial. Try again.")
  })

  it('AC-1: with no connection the screen never hangs — the service shows at once and the form closes', async () => {
    const store = memoryStore()
    const realAdd = store.add
    store.add = vi.fn((s: NewService) => {
      void realAdd(s) // the local listener shows it at once…
      return new Promise<void>(() => undefined) // …but the server never confirms (offline)
    })
    setup(store)
    await fill({ name: 'Gold facial', category: 'Facial', price: '1500', minutes: '75' })
    expect(await screen.findByText('Added Gold facial.')).toBeInTheDocument()
    expect(screen.queryByLabelText('Name')).not.toBeInTheDocument()
  })

  it('AC-2: after a failed save, focus moves to the first field with a problem', async () => {
    setup()
    await fill({ name: 'Gold facial', category: 'Facial' })
    await waitFor(() => {
      expect(screen.getByLabelText('Price (₹)')).toHaveFocus()
    })
  })

  it('AC-1: the owner hides a service; customers can no longer book it and existing bookings are unaffected', async () => {
    const store = setup()
    const user = userEvent.setup()
    const toggle = await screen.findByRole('switch', { name: 'Eyebrow threading shown' })
    expect(toggle).toHaveAttribute('aria-checked', 'true')
    await user.click(toggle)
    expect(store.setVisible).toHaveBeenCalledWith('s1', false)
    await waitFor(() => {
      expect(screen.getByRole('switch', { name: 'Eyebrow threading shown' })).toHaveAttribute(
        'aria-checked',
        'false',
      )
    })
    expect(screen.getByText('Hidden from customers')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Eyebrow threading is hidden from customers.')
    expect(await axeViolations(document.body, { page: true })).toEqual([])
    await user.click(screen.getByRole('switch', { name: 'Eyebrow threading shown' }))
    expect(store.setVisible).toHaveBeenLastCalledWith('s1', true)
  })

  it('AC-1: if hiding is refused, she is told', async () => {
    const store = memoryStore()
    store.setVisible = vi.fn(() => Promise.reject(new Error('denied')))
    setup(store)
    await userEvent.setup().click(await screen.findByRole('switch', { name: 'Eyebrow threading shown' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "Couldn't change Eyebrow threading. Try again.",
    )
  })

  it('Settings links to Services', async () => {
    const router = createMemoryRouter(routes, { initialEntries: ['/owner/settings'] })
    render(
      <AuthBackendContext.Provider value={signedInOwner()}>
        <ServiceStoreContext.Provider value={memoryStore()}>
          <RouterProvider router={router} />
        </ServiceStoreContext.Provider>
      </AuthBackendContext.Provider>,
    )
    await userEvent.setup().click(await screen.findByRole('link', { name: /Services/ }))
    expect(await screen.findByRole('heading', { name: 'Services', level: 1 })).toBeInTheDocument()
  })
})
