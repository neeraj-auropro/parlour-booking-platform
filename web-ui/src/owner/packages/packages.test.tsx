import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { routes } from '../../app/routes'
import { AuthBackendContext } from '../../auth/backend'
import type { Package } from '../../booking/packages'
import { axeViolations } from '../../test/axe'
import { signedInOwner } from '../../test/fakeAuth'
import type { Service } from '../services/serviceStore'
import { PackageStoreContext, type PackageData, type PackageStore } from './packageStore'

const svc = (id: string, name: string, minutes: number, price: number, visible = true): Service => ({
  id,
  name,
  minutes,
  price,
  visible,
  categoryId: 'c1',
  order: 1,
})

function memoryStore(start: Partial<PackageData> = {}) {
  let data: PackageData = {
    categories: [{ id: 'c1', name: 'Facial', order: 1 }],
    services: [
      svc('s1', 'Eyebrow threading', 15, 60),
      svc('s5', 'Fruit facial', 60, 900),
      svc('s7', 'Hair spa', 60, 1200),
    ],
    packages: [],
    ...start,
  }
  let listener: ((d: PackageData) => void) | undefined
  const store: PackageStore = {
    watch: vi.fn((cb: (d: PackageData) => void) => {
      listener = cb
      cb(data)
      return () => {
        listener = undefined
      }
    }),
    add: vi.fn((pkg: Omit<Package, 'id'>) => {
      data = { ...data, packages: [...data.packages, { ...pkg, id: `p${String(data.packages.length + 1)}` }] }
      listener?.(data)
      return Promise.resolve()
    }),
  }
  /** A change made elsewhere (another tab or phone) arriving in the live data. */
  const push = (change: Partial<PackageData>) => {
    data = { ...data, ...change }
    listener?.(data)
  }
  return Object.assign(store, { push })
}

function setup(store: PackageStore = memoryStore(), path = '/owner/settings/packages') {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  render(
    <AuthBackendContext.Provider value={signedInOwner()}>
      <PackageStoreContext.Provider value={store}>
        <RouterProvider router={router} />
      </PackageStoreContext.Provider>
    </AuthBackendContext.Provider>,
  )
  return store
}

const card = (name: string) => screen.getByRole('heading', { name, level: 2 }).closest('li') as HTMLElement

describe('packages', () => {
  it('AC-1: the owner creates a package from existing services with a package price → customers see what is included, the total duration and the saving', async () => {
    const store = setup()
    expect(await screen.findByRole('heading', { name: 'Packages', level: 1 })).toBeInTheDocument()
    expect(screen.getByText('No packages yet')).toBeInTheDocument()
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Add a package' }))
    expect(screen.getByLabelText('Name')).toHaveFocus()
    await user.type(screen.getByLabelText('Name'), 'Festival ready')
    await user.type(screen.getByLabelText('Package price (₹)'), '1900')
    await user.click(screen.getByRole('checkbox', { name: /Fruit facial/ }))
    await user.click(screen.getByRole('checkbox', { name: /Eyebrow threading/ }))
    await user.click(screen.getByRole('checkbox', { name: /Hair spa/ }))
    expect(screen.getByText('Full price ₹2,160 · 2 hr 15 min · customers save ₹260')).toBeInTheDocument()
    expect(await axeViolations(document.body, { page: true })).toEqual([])
    await user.click(screen.getByRole('button', { name: 'Save package' }))
    expect(store.add).toHaveBeenCalledWith({
      name: 'Festival ready',
      price: 1900,
      serviceIds: ['s5', 's1', 's7'],
      order: 1,
      visible: true,
    })
    const added = card('Festival ready')
    expect(within(added).getByText('₹1,900')).toBeInTheDocument()
    expect(within(added).getByText('Fruit facial, Eyebrow threading, Hair spa')).toBeInTheDocument()
    expect(within(added).getByText('2 hr 15 min · customers save ₹260')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Added Festival ready.')
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Add a package' })).toHaveFocus()
    })
  })

  it('AC-1: every missing or invalid field says what is wrong, and nothing is saved', async () => {
    const store = setup()
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Add a package' }))
    await user.click(screen.getByRole('button', { name: 'Save package' }))
    expect(screen.getByLabelText('Name')).toHaveAccessibleDescription('Enter a package name.')
    expect(screen.getByLabelText('Package price (₹)')).toHaveAccessibleDescription(
      'Enter the package price in rupees.',
    )
    expect(screen.getByRole('group', { name: 'Services included' })).toHaveAccessibleDescription(
      'Choose at least 2 services.',
    )
    expect(screen.getByLabelText('Name')).toHaveFocus()
    await user.type(screen.getByLabelText('Name'), 'Duo')
    await user.type(screen.getByLabelText('Package price (₹)'), '960')
    await user.click(screen.getByRole('checkbox', { name: /Fruit facial/ }))
    await user.click(screen.getByRole('checkbox', { name: /Eyebrow threading/ }))
    await user.click(screen.getByRole('button', { name: 'Save package' }))
    expect(screen.getByLabelText('Package price (₹)')).toHaveAccessibleDescription(
      'The package price must be below the full price (₹960) so customers save.',
    )
    // Editing a field clears its message straight away.
    await user.clear(screen.getByLabelText('Package price (₹)'))
    expect(screen.getByLabelText('Package price (₹)')).not.toHaveAttribute('aria-invalid')
    await user.type(screen.getByLabelText('Package price (₹)'), '9.5')
    await user.click(screen.getByRole('button', { name: 'Save package' }))
    expect(screen.getByLabelText('Package price (₹)')).toHaveAccessibleDescription(
      'The price must be a whole number of rupees above 0.',
    )
    expect(store.add).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.getByRole('button', { name: 'Add a package' })).toHaveFocus()
  })

  it('V-1: a package whose included service is hidden is hidden too, with a note shown to the owner', async () => {
    const store = memoryStore({
      services: [
        svc('s1', 'Eyebrow threading', 15, 60),
        svc('s5', 'Fruit facial', 60, 900),
        svc('s7', 'Hair spa', 60, 1200, false),
      ],
      packages: [
        { id: 'p1', name: 'Festival ready', price: 1900, serviceIds: ['s5', 's7'], order: 1, visible: true },
        { id: 'p2', name: 'Brows and glow', price: 900, serviceIds: ['s5', 's1'], order: 2, visible: true },
      ],
    })
    setup(store)
    await screen.findByRole('heading', { name: 'Festival ready', level: 2 })
    expect(
      within(card('Festival ready')).getByText(
        'Hidden from customers: includes Hair spa, which is not on the menu.',
      ),
    ).toBeInTheDocument()
    expect(within(card('Brows and glow')).queryByText(/Hidden from customers/)).toBeNull()
    // Only services customers can book are offered for a new package.
    await userEvent.setup().click(screen.getByRole('button', { name: 'Add a package' }))
    expect(screen.queryByRole('checkbox', { name: /Hair spa/ })).toBeNull()
    expect(screen.getByRole('checkbox', { name: /Fruit facial/ })).toBeInTheDocument()
  })

  it('AC-1: a single service is not a package', async () => {
    const store = setup()
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Add a package' }))
    await user.type(screen.getByLabelText('Name'), 'Solo')
    await user.type(screen.getByLabelText('Package price (₹)'), '500')
    await user.click(screen.getByRole('checkbox', { name: /Fruit facial/ }))
    await user.click(screen.getByRole('button', { name: 'Save package' }))
    expect(screen.getByRole('group', { name: 'Services included' })).toHaveAccessibleDescription(
      'Choose at least 2 services.',
    )
    expect(store.add).not.toHaveBeenCalled()
  })

  it('AC-1: a ticked service hidden elsewhere while the form is open is not saved into the package', async () => {
    const store = memoryStore()
    setup(store)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Add a package' }))
    await user.type(screen.getByLabelText('Name'), 'Trio')
    await user.type(screen.getByLabelText('Package price (₹)'), '1500')
    await user.click(screen.getByRole('checkbox', { name: /Fruit facial/ }))
    await user.click(screen.getByRole('checkbox', { name: /Eyebrow threading/ }))
    await user.click(screen.getByRole('checkbox', { name: /Hair spa/ }))
    act(() => {
      store.push({
        services: [
          svc('s1', 'Eyebrow threading', 15, 60),
          svc('s5', 'Fruit facial', 60, 900),
          svc('s7', 'Hair spa', 60, 1200, false),
        ],
      })
    })
    await user.click(screen.getByRole('button', { name: 'Save package' }))
    expect(store.add).not.toHaveBeenCalled()
    expect(screen.getByRole('group', { name: 'Services included' })).toHaveAccessibleDescription(
      'A service you ticked is no longer on the menu. Check the list and save again.',
    )
    expect(screen.getByRole('group', { name: 'Services included' })).toHaveFocus()
    // Saving again (at a price below the two remaining services) saves what is now ticked.
    await user.clear(screen.getByLabelText('Package price (₹)'))
    await user.type(screen.getByLabelText('Package price (₹)'), '900')
    await user.click(screen.getByRole('button', { name: 'Save package' }))
    expect(store.add).toHaveBeenCalledWith(expect.objectContaining({ serviceIds: ['s5', 's1'] }))
  })

  it('with fewer than 2 services on the menu, a package cannot be started', async () => {
    setup(memoryStore({ services: [svc('s1', 'Eyebrow threading', 15, 60)] }))
    expect(await screen.findByText('Add at least 2 services to the menu first.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add a package' })).toBeDisabled()
  })

  it('a refused save is reported', async () => {
    const store = memoryStore()
    store.add = vi.fn(() => Promise.reject(new Error('denied')))
    setup(store)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Add a package' }))
    await user.type(screen.getByLabelText('Name'), 'Duo')
    await user.type(screen.getByLabelText('Package price (₹)'), '900')
    await user.click(screen.getByRole('checkbox', { name: /Fruit facial/ }))
    await user.click(screen.getByRole('checkbox', { name: /Eyebrow threading/ }))
    await user.click(screen.getByRole('button', { name: 'Save package' }))
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't save Duo. Try again.")
  })

  it('a load failure can be retried', async () => {
    const store = memoryStore()
    let calls = 0
    const ok = store.watch
    store.watch = vi.fn((cb: (d: PackageData) => void, onError: () => void) => {
      calls += 1
      if (calls === 1) {
        onError()
        return () => undefined
      }
      return ok(cb, onError)
    })
    setup(store)
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('No packages yet')).toBeInTheDocument()
  })

  it('Settings links to Packages', async () => {
    setup(memoryStore(), '/owner/settings')
    await userEvent.setup().click(await screen.findByRole('link', { name: /Packages/ }))
    expect(await screen.findByRole('heading', { name: 'Packages', level: 1 })).toBeInTheDocument()
  })
})

describe('offline: an empty package list from the phone cache is not an answer (CX-013)', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.useRealTimers()
  })
  /** The store's first answer is the phone's empty cache; `server` answers later. */
  function cachedEmpty() {
    const store = memoryStore()
    let listener: ((d: PackageData, meta?: { fromCache: boolean }) => void) | undefined
    store.watch = vi.fn((cb: (d: PackageData, meta?: { fromCache: boolean }) => void) => {
      listener = cb
      cb({ packages: [], services: [], categories: [] }, { fromCache: true })
      return () => undefined
    })
    const server = () => {
      act(() => {
        listener?.({ packages: [], services: [], categories: [] }, { fromCache: false })
      })
    }
    return { store, server }
  }

  it('offline: says it could not load, never "No packages yet", until the server answers', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    const { store, server } = cachedEmpty()
    setup(store)
    expect(await screen.findByText("Couldn't load packages.")).toBeInTheDocument()
    expect(screen.queryByText('No packages yet')).not.toBeInTheDocument()
    server()
    expect(await screen.findByText('No packages yet')).toBeInTheDocument()
  })

  it('online: keeps loading; after 10 s with no server answer it says it could not load', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true)
    const { store } = cachedEmpty()
    setup(store)
    await waitFor(() => {
      expect(store.watch).toHaveBeenCalled()
    })
    expect(screen.queryByText('No packages yet')).not.toBeInTheDocument()
    expect(screen.queryByText("Couldn't load packages.")).not.toBeInTheDocument()
    act(() => {
      vi.advanceTimersByTime(10_000)
    })
    expect(await screen.findByText("Couldn't load packages.")).toBeInTheDocument()
  })

  it('a store error stays until Try again, even if another of its listeners keeps answering', async () => {
    const store = memoryStore()
    const real = store.watch
    store.watch = vi.fn((cb: (d: PackageData, meta?: { fromCache: boolean }) => void, onError: () => void) =>
      real((d) => {
        cb(d, { fromCache: false })
        onError() // one listener failed (permission, quota)…
        cb(d, { fromCache: false }) // …while another one still sends
      }, onError),
    )
    setup(store)
    expect(await screen.findByText("Couldn't load packages.")).toBeInTheDocument()
  })
})
