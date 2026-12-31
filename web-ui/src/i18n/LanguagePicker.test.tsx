import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { routes } from '../app/routes'
import { AuthBackendContext } from '../auth/backend'
import { CustomerStoreContext } from '../booking/customerStore'
import { HomeStoreContext, type ParlourHome } from '../home/homeStore'
import { axeViolations } from '../test/axe'
import { fakeAuth } from '../test/fakeAuth'
import { translate } from './catalogue'
import { I18nProvider } from './I18nProvider'
import { LANG_KEY } from './languages'
import { LanguageRow } from './LanguagePicker'

const HOME: ParlourHome = {
  name: 'Rose Parlour',
  tagline: '',
  area: 'Sample Area, Hyderabad',
  phone: '+91 90000 00000',
  hours: { mon: null, tue: null, wed: null, thu: null, fri: null, sat: null, sun: null },
  breaks: [],
  blocks: [],
  offers: [],
  reviews: [],
}

function setup(path = '/') {
  const auth = fakeAuth()
  auth.emit(null)
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  render(
    <I18nProvider initial="en">
      <AuthBackendContext.Provider value={auth}>
        <CustomerStoreContext.Provider
          value={{ saveDetails: () => Promise.resolve(), loadDetails: () => Promise.resolve(null) }}
        >
          <HomeStoreContext.Provider value={{ load: () => Promise.resolve(HOME) }}>
            <RouterProvider router={router} />
          </HomeStoreContext.Provider>
        </CustomerStoreContext.Provider>
      </AuthBackendContext.Provider>
    </I18nProvider>,
  )
  return router
}

beforeEach(() => {
  localStorage.clear()
})
afterEach(cleanup)

describe('language picker (LNG-001 AC-2)', () => {
  it('AC-2: the header button opens a menu of each language in its own script, and a pick changes the screen at once', async () => {
    const router = setup()
    await screen.findByRole('heading', { level: 1, name: 'Rose Parlour' })
    const button = screen.getByRole('button', { name: /^Language: English/ })
    expect(button).toHaveAttribute('aria-haspopup', 'menu')
    expect(button).toHaveAttribute('aria-expanded', 'false')
    await userEvent.click(button)
    const menu = screen.getByRole('menu')
    const english = within(menu).getByRole('menuitemradio', { name: 'English' })
    const telugu = within(menu).getByRole('menuitemradio', { name: 'తెలుగు' })
    expect(english).toHaveAttribute('lang', 'en')
    expect(telugu).toHaveAttribute('lang', 'te')
    expect(english).toHaveAttribute('aria-checked', 'true')
    expect(await axeViolations()).toEqual([])

    await userEvent.click(telugu)
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: translate('te', 'home.bookNow') })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: translate('te', 'nav.home') })).toBeInTheDocument()
    expect(document.documentElement.lang).toBe('te')
    expect(localStorage.getItem(LANG_KEY)).toBe('te')
    // the same page, no navigation or reload
    expect(router.state.location.pathname).toBe('/')
    expect(screen.getByRole('button', { name: /తెలుగు/ })).toHaveFocus()
  })

  it('AC-2: Escape closes the menu and returns focus to the button; arrow keys move between the two', async () => {
    setup()
    await screen.findByRole('heading', { level: 1, name: 'Rose Parlour' })
    const button = screen.getByRole('button', { name: /^Language: English/ })
    await userEvent.click(button)
    expect(screen.getByRole('menuitemradio', { name: 'English' })).toHaveFocus()
    await userEvent.keyboard('{ArrowDown}')
    expect(screen.getByRole('menuitemradio', { name: 'తెలుగు' })).toHaveFocus()
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(button).toHaveFocus()
    expect(document.documentElement.lang).toBe('en')
    // Tab also closes it, and focus is not lost with the menu
    await userEvent.click(button)
    await userEvent.keyboard('{Tab}')
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(button).toHaveFocus()
  })

  it('AC-2: the Me tab has a Language row; a pick applies at once', async () => {
    setup('/me')
    const group = await screen.findByRole('radiogroup', { name: 'Language' })
    expect(within(group).getByRole('radio', { name: 'English' })).toBeChecked()
    await userEvent.click(within(group).getByRole('radio', { name: 'తెలుగు' }))
    expect(screen.getByRole('radiogroup', { name: translate('te', 'lang.rowLabel') })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: translate('te', 'nav.me') })).toBeInTheDocument()
    expect(document.documentElement.lang).toBe('te')
    expect(await axeViolations()).toEqual([])
  })

  it('AC-2: what she typed on the screen is kept when she switches', async () => {
    render(
      <I18nProvider initial="en">
        <label>
          Name
          <input />
        </label>
        <LanguageRow />
      </I18nProvider>,
    )
    await userEvent.type(screen.getByRole('textbox', { name: 'Name' }), 'Asha')
    await userEvent.click(screen.getByRole('radio', { name: 'తెలుగు' }))
    expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue('Asha')
  })
})
