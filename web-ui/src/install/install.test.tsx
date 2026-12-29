import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, MemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { routes } from '../app/routes'
import { HomeStoreContext, type ParlourHome } from '../home/homeStore'
import { OwnerLayout } from '../owner/OwnerLayout'
import { axeViolations } from '../test/axe'
import { captureInstallPrompt, DISMISS_KEY, resetInstallState, type InstallPromptEvent } from './install'

const HOME: ParlourHome = {
  name: 'Rose Parlour',
  tagline: 'Beauty care, by appointment',
  area: 'Sample Area, Hyderabad',
  phone: '+91 90000 00000',
  hours: { mon: null, tue: null, wed: null, thu: null, fri: null, sat: null, sun: null },
  breaks: [],
  blocks: [],
  offers: [],
  reviews: [],
}
const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'
const ANDROID =
  'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'

function setup() {
  const router = createMemoryRouter(routes, { initialEntries: ['/'] })
  render(
    <HomeStoreContext.Provider value={{ load: () => Promise.resolve(HOME) }}>
      <RouterProvider router={router} />
    </HomeStoreContext.Provider>,
  )
}

/** What Chrome fires when the app can be installed: the page keeps it and shows its own Install button. */
function offerInstall(outcome: 'accepted' | 'dismissed' = 'accepted') {
  const e = new Event('beforeinstallprompt', { cancelable: true }) as InstallPromptEvent
  const prompt = vi.fn(() => Promise.resolve())
  Object.assign(e, { prompt, userChoice: Promise.resolve({ outcome }) })
  act(() => {
    window.dispatchEvent(e)
  })
  return { event: e, prompt }
}

const banner = () => screen.queryByRole('region', { name: 'Add to home screen' })

beforeEach(() => {
  localStorage.clear()
  resetInstallState()
  captureInstallPrompt(window)
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(ANDROID)
})
afterEach(() => {
  vi.restoreAllMocks()
})

describe('add to home screen', () => {
  it("AC-1: Install opens the browser's install dialog; the banner goes once installed", async () => {
    setup()
    await screen.findByRole('heading', { level: 1, name: 'Rose Parlour' })
    expect(banner()).toBeNull() // no offer from the browser yet: nothing to press
    const { event, prompt } = offerInstall()
    expect(event.defaultPrevented).toBe(true) // the browser's mini-bar is replaced by our button
    expect(await screen.findByRole('region', { name: 'Add to home screen' })).toHaveTextContent(
      'Open this app like any other, straight from your home screen.',
    )
    expect(await axeViolations(document.body, { page: true })).toEqual([])
    await userEvent.setup().click(screen.getByRole('button', { name: 'Install' }))
    expect(prompt).toHaveBeenCalledTimes(1)
    act(() => {
      window.dispatchEvent(new Event('appinstalled'))
    })
    await waitFor(() => {
      expect(banner()).toBeNull()
    })
  })

  it("AC-1: installed from Chrome's own menu instead: the banner goes too", async () => {
    setup()
    offerInstall()
    expect(await screen.findByRole('region', { name: 'Add to home screen' })).toBeInTheDocument()
    act(() => {
      window.dispatchEvent(new Event('appinstalled'))
    })
    await waitFor(() => {
      expect(banner()).toBeNull()
    })
  })

  it('AC-1: inside the installed app (full screen) there is no banner', async () => {
    // jsdom has no matchMedia: give it one that says the app runs full screen (display-mode: standalone).
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: (q: string) => ({ matches: q.includes('standalone'), media: q }) as MediaQueryList,
    })
    try {
      setup()
      await screen.findByRole('heading', { level: 1, name: 'Rose Parlour' })
      offerInstall()
      expect(banner()).toBeNull()
    } finally {
      Reflect.deleteProperty(window, 'matchMedia')
    }
  })

  it('AC-2: on iPhone Safari, Install shows the Share → Add to Home Screen steps', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(IPHONE)
    setup()
    expect(await screen.findByRole('region', { name: 'Add to home screen' })).toBeInTheDocument()
    await userEvent.setup().click(screen.getByRole('button', { name: 'Install' }))
    const help = await screen.findByRole('dialog', { name: 'Add to your home screen' })
    // Current iOS: Share sits in the toolbar or, on newer iPhones, in the ••• menu; on iPad it is at the top.
    expect(help).toHaveTextContent(
      "Tap Share (the square with an arrow). On newer iPhones it's in the ••• menu.",
    )
    expect(help).toHaveTextContent('Scroll down and tap Add to Home Screen.')
    expect(help).not.toHaveTextContent('Open this page in Safari first')
    expect(help).toHaveTextContent('Tap Add. The app opens from your home screen like any other.')
    expect(await axeViolations(document.body)).toEqual([])
    await userEvent.setup().click(screen.getByRole('button', { name: 'Got it' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('AC-2: in another iPhone browser (Chrome, an in-app browser) the steps start with opening Safari', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(IPHONE.replace('Version/17.0', 'CriOS/131.0.0.0'))
    setup()
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Install' }))
    const steps = within(await screen.findByRole('dialog', { name: 'Add to your home screen' })).getAllByRole(
      'listitem',
    )
    expect(steps[0]).toHaveTextContent('Open this page in Safari first')
  })

  it('Not now hides the banner on this phone for 14 days, then it comes back', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(IPHONE)
    setup()
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Not now' }))
    expect(banner()).toBeNull()
    expect(Number(localStorage.getItem(DISMISS_KEY))).toBeGreaterThan(0)
    // 13 days later: still hidden; 15 days later: offered again.
    localStorage.setItem(DISMISS_KEY, String(Date.now() - 13 * 86_400_000))
    cleanup()
    resetInstallState()
    setup()
    await screen.findAllByRole('heading', { level: 1, name: 'Rose Parlour' })
    expect(banner()).toBeNull()
    localStorage.setItem(DISMISS_KEY, String(Date.now() - 15 * 86_400_000))
    cleanup()
    resetInstallState()
    setup()
    expect(await screen.findByRole('region', { name: 'Add to home screen' })).toBeInTheDocument()
  })

  it('V-1: offline, the app says booking needs internet; back online the message goes', async () => {
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true)
    setup()
    // The live region is always there (empty while online), so screen readers announce the message when it appears.
    const region = await screen.findByTestId('offline-notice')
    expect(region).toHaveAttribute('aria-live', 'polite')
    expect(region).toBeEmptyDOMElement()
    online.mockReturnValue(false)
    act(() => {
      window.dispatchEvent(new Event('offline'))
    })
    expect(region).toHaveTextContent("You're offline. Booking needs internet — you can still look around.")
    online.mockReturnValue(true)
    act(() => {
      window.dispatchEvent(new Event('online'))
    })
    expect(region).toBeEmptyDOMElement()
  })

  it('V-1: the owner screens say it too', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    render(
      <MemoryRouter>
        <OwnerLayout />
      </MemoryRouter>,
    )
    expect(screen.getByTestId('offline-notice')).toHaveTextContent('Booking needs internet')
  })
})
