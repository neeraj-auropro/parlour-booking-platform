// LNG-001 (Q3): the owner area and owner sign-in stay English, with lang="en", until LNG-003 — even on a phone where
// a customer chose Telugu.
import { cleanup, render, screen } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it } from 'vitest'
import { routes } from '../app/routes'
import { AuthBackendContext } from '../auth/backend'
import { translate } from '../i18n/catalogue'
import { I18nProvider } from '../i18n/I18nProvider'
import { fakeAuth } from '../test/fakeAuth'

afterEach(cleanup)

describe('owner area language (LNG-001 Q3)', () => {
  it('V-4: with Telugu chosen, the owner sign-in is English with lang="en", and the customer side gets Telugu back', async () => {
    const auth = fakeAuth()
    auth.emit(null)
    const router = createMemoryRouter(routes, { initialEntries: ['/owner'] })
    render(
      <I18nProvider initial="te">
        <AuthBackendContext.Provider value={auth}>
          <RouterProvider router={router} />
        </AuthBackendContext.Provider>
      </I18nProvider>,
    )
    // the owner chunk is lazy: allow for a busy machine
    expect(await screen.findByRole('button', { name: 'Sign in' }, { timeout: 4000 })).toBeInTheDocument()
    expect(document.documentElement.lang).toBe('en')
    // no customer header language button in the owner area
    expect(screen.queryByRole('button', { name: /తెలుగు/ })).not.toBeInTheDocument()

    await router.navigate('/')
    expect(
      await screen.findByRole('link', { name: translate('te', 'home.bookNow') }, { timeout: 4000 }),
    ).toBeInTheDocument()
    expect(document.documentElement.lang).toBe('te')
  })
})
