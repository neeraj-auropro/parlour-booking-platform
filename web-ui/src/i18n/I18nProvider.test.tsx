import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { FixedLanguage, I18nProvider } from './I18nProvider'
import { LANG_KEY } from './languages'
import { translate } from './catalogue'
import { useI18n } from './useI18n'

function Probe() {
  const { lang, t, fmt, setLanguage } = useI18n()
  return (
    <div>
      <p data-testid="lang">{lang}</p>
      <p data-testid="text">{t('home.bookNow')}</p>
      <p data-testid="time">{fmt.time('16:45')}</p>
      <button
        type="button"
        onClick={() => {
          setLanguage(lang === 'en' ? 'te' : 'en')
        }}
      >
        switch
      </button>
    </div>
  )
}

beforeEach(() => {
  localStorage.clear()
  document.documentElement.lang = 'en'
})
afterEach(cleanup)

describe('language provider (LNG-001)', () => {
  it('V-4: with no provider every screen is English (existing tests need nothing)', () => {
    render(<Probe />)
    expect(screen.getByTestId('lang')).toHaveTextContent('en')
    expect(screen.getByTestId('text')).toHaveTextContent('Book now')
    expect(screen.getByTestId('time')).toHaveTextContent('4:45 PM')
  })

  it('V-4: <html lang> follows every switch, and the choice is kept on this phone', async () => {
    render(
      <I18nProvider initial="en">
        <Probe />
      </I18nProvider>,
    )
    expect(document.documentElement.lang).toBe('en')
    await userEvent.click(screen.getByRole('button', { name: 'switch' }))
    expect(document.documentElement.lang).toBe('te')
    expect(screen.getByTestId('text')).toHaveTextContent(translate('te', 'home.bookNow'))
    expect(localStorage.getItem(LANG_KEY)).toBe('te')
    await userEvent.click(screen.getByRole('button', { name: 'switch' }))
    expect(document.documentElement.lang).toBe('en')
    expect(localStorage.getItem(LANG_KEY)).toBe('en')
  })

  it('AC-1: with no choice yet it starts in the phone choice, then the browser language', () => {
    localStorage.setItem(LANG_KEY, 'te')
    render(
      <I18nProvider>
        <Probe />
      </I18nProvider>,
    )
    expect(screen.getByTestId('lang')).toHaveTextContent('te')
    expect(document.documentElement.lang).toBe('te')
  })

  it('V-4: the owner area stays English with lang="en" until LNG-003, and the customer language returns after', async () => {
    function Shell() {
      const [owner, setOwner] = useState(false)
      return (
        <I18nProvider initial="te">
          <button
            type="button"
            onClick={() => {
              setOwner((o) => !o)
            }}
          >
            owner
          </button>
          {owner ? (
            <FixedLanguage lang="en">
              <Probe />
            </FixedLanguage>
          ) : (
            <Probe />
          )}
        </I18nProvider>
      )
    }
    render(<Shell />)
    expect(document.documentElement.lang).toBe('te')
    await userEvent.click(screen.getByRole('button', { name: 'owner' }))
    expect(document.documentElement.lang).toBe('en')
    expect(screen.getByTestId('text')).toHaveTextContent('Book now')
    await userEvent.click(screen.getByRole('button', { name: 'owner' }))
    expect(document.documentElement.lang).toBe('te')
    expect(screen.getByTestId('text')).toHaveTextContent(translate('te', 'home.bookNow'))
  })

  it('V-4: an owner screen opened directly keeps lang="en" (its effect runs before the provider)', () => {
    render(
      <I18nProvider initial="te">
        <FixedLanguage lang="en">
          <Probe />
        </FixedLanguage>
      </I18nProvider>,
    )
    expect(document.documentElement.lang).toBe('en')
  })
})
