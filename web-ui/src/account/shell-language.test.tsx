// LNG-002 group A: the app shell, install help, UI kit, sign-in and profile in Telugu; English stays as it was.
import { act, cleanup, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, MemoryRouter, RouterProvider, type RouteObject } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppErrorBoundary } from '../app/AppErrorBoundary'
import { ErrorScreen } from '../app/ErrorScreen'
import * as log from '../app/log'
import { routes } from '../app/routes'
import { AuthBackendContext } from '../auth/backend'
import { CustomerStoreContext, type CustomerStore } from '../booking/customerStore'
import { HomeStoreContext, type ParlourHome } from '../home/homeStore'
import { translate, type MessageKey } from '../i18n/catalogue'
import { NATIVE_NAME } from '../i18n/languages'
import { InstallBanner, OfflineNotice } from '../install/InstallBanner'
import { captureInstallPrompt, resetInstallState, type InstallPromptEvent } from '../install/install'
import { fakeAuth, type FakeAuth } from '../test/fakeAuth'
import { englishLeft, renderInLanguage } from '../test/telugu'
import { Dialog, EmptyState, ErrorState, Skeleton } from '../ui'

const te = (key: MessageKey, params?: Record<string, string | number>) => translate('te', key, params)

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
/** Apple's own menu names, kept as the iPhone shows them (strings file, point 8). */
const IPHONE_MENU = ['Share', 'Add to Home Screen', 'Add']
/** What the customer typed or Google gave: stays as typed (C-083). */
const TYPED = ['Rose Parlour', 'Priya Sharma', 'Priya', 'priya@example.com']

/**
 * English left in the page's <main>. The header's bell is group D's; the language row names English in English on
 * purpose (LNG-001: each language in its own script).
 */
const mainLeft = (allowed: readonly string[] = []) =>
  englishLeft(screen.getByRole('main'), [...allowed, NATIVE_NAME.en])

function renderRoutes(
  path: string,
  opts: {
    auth?: FakeAuth
    saved?: Awaited<ReturnType<CustomerStore['loadDetails']>>
    failLoad?: boolean
  } = {},
) {
  const auth = opts.auth ?? fakeAuth()
  let stored = opts.saved ?? null
  const store: CustomerStore = {
    saveDetails: vi.fn((_uid: string, d: { name: string; phone: string; guest: boolean }) => {
      stored = d
      return Promise.resolve()
    }),
    loadDetails: vi.fn(() =>
      opts.failLoad ? Promise.reject(new Error('offline')) : Promise.resolve(stored),
    ),
  }
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  const r = renderInLanguage(
    'te',
    <AuthBackendContext.Provider value={auth}>
      <CustomerStoreContext.Provider value={store}>
        <HomeStoreContext.Provider value={{ load: () => Promise.resolve(HOME) }}>
          <RouterProvider router={router} />
        </HomeStoreContext.Provider>
      </CustomerStoreContext.Provider>
    </AuthBackendContext.Provider>,
  )
  return { ...r, auth, store, router }
}

function signedOut() {
  const auth = fakeAuth()
  auth.emit(null)
  return auth
}

function signedInPriya() {
  const auth = fakeAuth()
  auth.emit({ uid: 'priya-google', email: 'priya@example.com', name: 'Priya Sharma' })
  return auth
}

const failGoogle = (auth: FakeAuth, code: string) => {
  auth.signInWithGoogle = vi.fn(() => Promise.reject(Object.assign(new Error(code), { code })))
}

beforeEach(() => {
  localStorage.clear()
  resetInstallState()
  captureInstallPrompt(window)
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(ANDROID)
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('LNG-002 group A: install help and offline notice in Telugu', () => {
  it('AC-1: Android install banner is in Telugu', async () => {
    const { container } = renderInLanguage('te', <InstallBanner />)
    const e = new Event('beforeinstallprompt', { cancelable: true }) as InstallPromptEvent
    Object.assign(e, {
      prompt: vi.fn(() => Promise.resolve()),
      userChoice: Promise.resolve({ outcome: 'accepted' }),
    })
    act(() => {
      window.dispatchEvent(e)
    })
    const banner = await screen.findByRole('region', { name: te('install.title') })
    expect(banner).toHaveTextContent(te('install.text'))
    expect(within(banner).getByRole('button', { name: te('install.install') })).toBeInTheDocument()
    expect(within(banner).getByRole('button', { name: te('install.notNow') })).toBeInTheDocument()
    expect(englishLeft(container)).toEqual([])
  })

  it('AC-1: iPhone steps (Safari, and another browser) are in Telugu', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(IPHONE.replace('Version/17.0', 'CriOS/131.0.0.0'))
    resetInstallState()
    renderInLanguage('te', <InstallBanner />)
    await userEvent.setup().click(await screen.findByRole('button', { name: te('install.install') }))
    const sheet = await screen.findByRole('dialog', { name: te('install.help.title') })
    for (const k of [
      'install.help.openSafari',
      'install.help.share',
      'install.help.addToHome',
      'install.help.add',
    ] as const)
      expect(within(sheet).getByText(te(k))).toBeInTheDocument()
    expect(within(sheet).getByRole('button', { name: te('common.gotIt') })).toBeInTheDocument()
    expect(within(sheet).getByRole('button', { name: te('common.closeLabel') })).toBeInTheDocument()
    expect(englishLeft(sheet, IPHONE_MENU)).toEqual([])
  })

  it('AC-1: offline notice is in Telugu', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    const { container } = renderInLanguage('te', <OfflineNotice />)
    expect(screen.getByTestId('offline-notice')).toHaveTextContent(te('error.offline'))
    expect(englishLeft(container)).toEqual([])
  })
})

describe('LNG-002 group A: app shell and UI kit in Telugu', () => {
  it('AC-1: not-found page is in Telugu', async () => {
    const { container } = renderRoutes('/no-such-page')
    expect(await screen.findByRole('heading', { name: te('error.notFound.title') })).toBeInTheDocument()
    expect(screen.getByText(te('error.notFound.text'))).toBeInTheDocument()
    expect(
      within(screen.getByRole('main')).getByRole('link', { name: te('common.goHome') }),
    ).toBeInTheDocument()
    expect(englishLeft(container)).toEqual([])
  })

  it('AC-1: route error panel is in Telugu', async () => {
    vi.spyOn(log, 'logError').mockImplementation(() => undefined)
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    function Boom(): never {
      throw new Error('boom')
    }
    const table: RouteObject[] = [{ path: '/', element: <Boom />, errorElement: <ErrorScreen /> }]
    const { container } = renderInLanguage('te', <RouterProvider router={createMemoryRouter(table)} />)
    const alert = await screen.findByRole('alert')
    expect(within(alert).getByRole('heading', { name: te('error.title') })).toBeInTheDocument()
    expect(alert).toHaveTextContent(te('error.body'))
    expect(within(alert).getByRole('button', { name: te('common.retry') })).toBeInTheDocument()
    expect(within(alert).getByRole('link', { name: te('common.goHome') })).toBeInTheDocument()
    expect(englishLeft(container)).toEqual([])
  })

  it('AC-1: the app error boundary panel is in Telugu', () => {
    vi.spyOn(log, 'logError').mockImplementation(() => undefined)
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    function Boom(): never {
      throw new Error('boom')
    }
    const { container } = renderInLanguage(
      'te',
      <AppErrorBoundary>
        <Boom />
      </AppErrorBoundary>,
    )
    expect(screen.getByRole('heading', { name: te('error.title') })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: te('common.retry') })).toBeInTheDocument()
    expect(englishLeft(container)).toEqual([])
  })

  it('AC-1: Skeleton, ErrorState and the dialog close button default to Telugu', () => {
    const { container } = renderInLanguage(
      'te',
      <MemoryRouter>
        <Skeleton />
        <ErrorState message={te('common.retryHint')} onRetry={() => undefined} />
        <EmptyState title={te('nav.bookings')} text={te('common.retryHint')} />
        <Dialog open title={te('install.help.title')} onClose={() => undefined}>
          <p>{te('install.text')}</p>
        </Dialog>
      </MemoryRouter>,
    )
    expect(screen.getByRole('status', { name: te('common.loading') })).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent(te('error.loadFailed'))
    expect(screen.getByRole('button', { name: te('common.retry') })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: te('common.closeLabel') })).toBeInTheDocument()
    expect(englishLeft(container)).toEqual([])
    expect(englishLeft(document.body)).toEqual([])
  })
})

describe('LNG-002 group A: sign in in Telugu', () => {
  it('AC-1: signed out, the Me tab is in Telugu', async () => {
    renderRoutes('/me', { auth: signedOut() })
    expect(await screen.findByRole('heading', { level: 1, name: te('signIn.title') })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: te('signIn.pitch.title') })).toBeInTheDocument()
    expect(screen.getByText(te('signIn.pitch.text'))).toBeInTheDocument()
    expect(screen.getByRole('button', { name: te('signIn.google') })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: te('signIn.guest') })).toHaveAttribute('href', '/menu')
    expect(mainLeft()).toEqual([])
  })

  it('AC-2: after Google sign-in, her Google name shows as given inside the Telugu sentence', async () => {
    renderRoutes('/me', { auth: signedOut() })
    await userEvent.setup().click(await screen.findByRole('button', { name: te('signIn.google') }))
    expect(await screen.findByText(te('signIn.signedInAs', { name: 'Priya Sharma' }))).toBeInTheDocument()
    expect(mainLeft(TYPED)).toEqual([])
  })

  it('AC-2: confirm-number step is in Telugu and keeps the number as typed', async () => {
    const auth = fakeAuth()
    auth.emit({ uid: 'guest-1', email: null, isAnonymous: true })
    renderRoutes('/me', { auth, saved: { name: 'Priya', phone: '9876543210', guest: true } })
    await userEvent.setup().click(await screen.findByRole('button', { name: te('signIn.google') }))
    expect(
      await screen.findByText(te('signIn.confirmNumber.question', { phone: '98765 43210' })),
    ).toBeInTheDocument()
    expect(screen.getByText(te('signIn.confirmNumber.text'))).toBeInTheDocument()
    expect(screen.getByRole('button', { name: te('signIn.confirmNumber.yes') })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: te('signIn.confirmNumber.no') })).toBeInTheDocument()
    expect(mainLeft(TYPED)).toEqual([])
    await userEvent.setup().click(screen.getByRole('button', { name: te('signIn.confirmNumber.yes') }))
    expect(await screen.findByText(te('signIn.linked'))).toBeInTheDocument()
  })

  it('AC-1: the existing-account warning and "stay as guest" are in Telugu', async () => {
    const auth = fakeAuth()
    auth.emit({ uid: 'guest-1', email: null, isAnonymous: true })
    failGoogle(auth, 'auth/credential-already-in-use')
    renderRoutes('/me', { auth })
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: te('signIn.google') }))
    expect(await screen.findByText(te('signIn.existing.title'))).toBeInTheDocument()
    expect(screen.getByText(te('signIn.existing.text'))).toBeInTheDocument()
    expect(screen.getByRole('button', { name: te('signIn.existing.signIn') })).toBeInTheDocument()
    expect(mainLeft()).toEqual([])
    await user.click(screen.getByRole('button', { name: te('signIn.existing.stayGuest') }))
    expect(await screen.findByText(te('signIn.stillGuest'))).toBeInTheDocument()
  })

  for (const [code, key] of [
    ['auth/popup-closed-by-user', 'signIn.cancelled'],
    ['auth/popup-blocked', 'signIn.popupBlocked'],
    ['auth/account-exists-with-different-credential', 'signIn.passwordAccount'],
    ['auth/network-request-failed', 'signIn.failed'],
  ] as const)
    it(`AC-1: sign-in message for ${code} is in Telugu`, async () => {
      const auth = signedOut()
      failGoogle(auth, code)
      renderRoutes('/me', { auth })
      await userEvent.setup().click(await screen.findByRole('button', { name: te('signIn.google') }))
      expect(await screen.findByText(te(key))).toBeInTheDocument()
      expect(mainLeft()).toEqual([])
    })
})

describe('LNG-002 group A: profile in Telugu', () => {
  it('AC-1: loading, then the profile in Telugu with her name as typed (AC-2)', async () => {
    renderRoutes('/me', {
      auth: signedInPriya(),
      saved: { name: 'Priya', phone: '9876543210', guest: false },
    })
    expect(screen.getByRole('status', { name: te('common.loading') })).toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: te('profile.title') })).toBeInTheDocument()
    expect(screen.getByLabelText(te('profile.nameField'))).toHaveValue('Priya')
    expect(screen.getByLabelText(te('profile.phoneField'))).toHaveValue('98765 43210')
    expect(screen.getByTestId('profile-name')).toHaveTextContent('Priya')
    expect(screen.getByRole('link', { name: te('common.myBookings') })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: te('common.signOut') })).toBeInTheDocument()
    expect(mainLeft(TYPED)).toEqual([])
    await userEvent.setup().click(screen.getByRole('button', { name: te('common.save') }))
    expect(await screen.findByText(te('common.saved'))).toBeInTheDocument()
  })

  it('AC-1: profile load error is in Telugu', async () => {
    renderRoutes('/me', { auth: signedInPriya(), failLoad: true })
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(te('profile.loadFailed'))
    expect(alert).toHaveTextContent(te('common.retryHint'))
    expect(within(alert).getByRole('button', { name: te('common.retry') })).toBeInTheDocument()
    expect(mainLeft()).toEqual([])
  })

  it('AC-1: save and sign-out failures are in Telugu', async () => {
    const auth = signedInPriya()
    auth.signOut = vi.fn(() => Promise.reject(new Error('offline')))
    const r = renderRoutes('/me', { auth, saved: { name: 'Priya', phone: '9876543210', guest: false } })
    r.store.saveDetails = vi.fn(() => Promise.reject(new Error('offline')))
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: te('common.save') }))
    expect(await screen.findByText(te('error.saveFailed'))).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: te('common.signOut') }))
    expect(await screen.findByText(te('profile.signOutFailed'))).toBeInTheDocument()
    expect(mainLeft(TYPED)).toEqual([])
  })

  it('AC-1: validation messages on the profile are in Telugu', async () => {
    renderRoutes('/me', {
      auth: signedInPriya(),
      saved: { name: 'Priya', phone: '9876543210', guest: false },
    })
    const user = userEvent.setup()
    await user.clear(await screen.findByLabelText(te('profile.nameField')))
    await user.clear(screen.getByLabelText(te('profile.phoneField')))
    await user.type(screen.getByLabelText(te('profile.phoneField')), '12345')
    await user.click(screen.getByRole('button', { name: te('common.save') }))
    expect(screen.getByLabelText(te('profile.nameField'))).toHaveAttribute('aria-invalid', 'true')
    expect(mainLeft(TYPED)).toEqual([])
  })
})
