import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthBackendContext } from '../auth/backend'
import { fakeAuth } from '../test/fakeAuth'
import { I18nProvider } from './I18nProvider'
import { LANG_KEY } from './languages'
import { LanguageRow } from './LanguagePicker'
import { LanguageStoreContext, type LanguageStore } from './languageStore'
import LanguageSync from './LanguageSync'
import { useI18n } from './useI18n'

function Lang() {
  return <p data-testid="lang">{useI18n().lang}</p>
}

function setup(store: LanguageStore, uid: string | null = 'priya') {
  const auth = fakeAuth()
  auth.emit(uid ? { uid, email: null, isAnonymous: uid.startsWith('guest') } : null)
  render(
    <I18nProvider initial="en">
      <AuthBackendContext.Provider value={auth}>
        <LanguageStoreContext.Provider value={store}>
          <LanguageSync />
          <Lang />
          <LanguageRow />
        </LanguageStoreContext.Provider>
      </AuthBackendContext.Provider>
    </I18nProvider>,
  )
  return auth
}

const fake = (record: { exists: boolean; language?: unknown }) => ({
  load: vi.fn(() => Promise.resolve({ exists: record.exists, language: record.language })),
  save: vi.fn(() => Promise.resolve()),
})

beforeEach(() => {
  localStorage.clear()
})
afterEach(cleanup)

describe('language on her record (LNG-001 AC-4)', () => {
  it('AC-4: on another phone her saved language beats this phone, and is kept on this phone too', async () => {
    localStorage.setItem(LANG_KEY, 'en')
    const store = fake({ exists: true, language: 'te' })
    setup(store)
    await waitFor(() => {
      expect(screen.getByTestId('lang')).toHaveTextContent('te')
    })
    expect(store.load).toHaveBeenCalledWith('priya')
    expect(localStorage.getItem(LANG_KEY)).toBe('te')
    // following her record is not a change of hers: nothing written back
    expect(store.save).not.toHaveBeenCalled()
  })

  it('AC-4: when she changes the language and has a record, it is saved on the record', async () => {
    const store = fake({ exists: true, language: 'en' })
    setup(store)
    await waitFor(() => {
      expect(store.load).toHaveBeenCalled()
    })
    await userEvent.click(screen.getByRole('radio', { name: 'తెలుగు' }))
    await waitFor(() => {
      expect(store.save).toHaveBeenCalledWith('priya', 'te')
    })
  })

  it('AC-4: with no record yet the choice stays on this phone only (no write)', async () => {
    const store = fake({ exists: false })
    setup(store, 'guest-1')
    await waitFor(() => {
      expect(store.load).toHaveBeenCalled()
    })
    await userEvent.click(screen.getByRole('radio', { name: 'తెలుగు' }))
    expect(screen.getByTestId('lang')).toHaveTextContent('te')
    await act(() => Promise.resolve())
    expect(store.save).not.toHaveBeenCalled()
    expect(localStorage.getItem(LANG_KEY)).toBe('te')
  })

  it('AC-4: a record made after she signed in (she saved her details) gets her next change', async () => {
    const answers = [
      { exists: false, language: undefined },
      { exists: true, language: undefined },
    ]
    const store = {
      load: vi.fn(() => Promise.resolve(answers.shift() ?? { exists: true, language: undefined })),
      save: vi.fn(() => Promise.resolve()),
    }
    setup(store)
    await waitFor(() => {
      expect(store.load).toHaveBeenCalledTimes(1)
    })
    await userEvent.click(screen.getByRole('radio', { name: 'తెలుగు' }))
    await waitFor(() => {
      expect(store.save).toHaveBeenCalledWith('priya', 'te')
    })
  })

  it('AC-4: a pick made while her record is still being read wins and is saved', async () => {
    let answer: (r: { exists: boolean; language: unknown }) => void = () => undefined
    const store = {
      load: vi.fn(
        () =>
          new Promise<{ exists: boolean; language: unknown }>((resolve) => {
            answer = resolve
          }),
      ),
      save: vi.fn(() => Promise.resolve()),
    }
    setup(store)
    await waitFor(() => {
      expect(store.load).toHaveBeenCalled()
    })
    await userEvent.click(screen.getByRole('radio', { name: 'తెలుగు' }))
    await act(async () => {
      answer({ exists: true, language: 'en' })
      await Promise.resolve()
    })
    expect(screen.getByTestId('lang')).toHaveTextContent('te')
    expect(store.save).toHaveBeenCalledWith('priya', 'te')
  })

  it('V-2: a pick made before someone else signs in on this phone never overwrites her record', async () => {
    const store = {
      load: vi.fn((uid: string) =>
        Promise.resolve(
          uid === 'priya' ? { exists: true, language: 'te' } : { exists: true, language: 'en' },
        ),
      ),
      save: vi.fn(() => Promise.resolve()),
    }
    const auth = setup(store, 'sister')
    await waitFor(() => {
      expect(store.load).toHaveBeenCalledWith('sister')
    })
    // the sister picks English (already English: pick Telugu then English, both saved on her own record)
    await userEvent.click(screen.getByRole('radio', { name: 'తెలుగు' }))
    await userEvent.click(screen.getByRole('radio', { name: 'English' }))
    store.save.mockClear()
    // she signs out and Priya signs in with no reload: Priya's record (te) wins and is not written over
    act(() => {
      auth.emit(null)
    })
    act(() => {
      auth.emit({ uid: 'priya', email: null, isAnonymous: false })
    })
    await waitFor(() => {
      expect(screen.getByTestId('lang')).toHaveTextContent('te')
    })
    expect(store.save).not.toHaveBeenCalledWith('priya', 'en')
  })

  it('AC-4: with no session nothing is read or written', async () => {
    const store = fake({ exists: true, language: 'te' })
    setup(store, null)
    await userEvent.click(screen.getByRole('radio', { name: 'తెలుగు' }))
    await act(() => Promise.resolve())
    expect(store.load).not.toHaveBeenCalled()
    expect(store.save).not.toHaveBeenCalled()
  })

  it('AC-4: a failed read or write never changes the screen or shows an error', async () => {
    const store = {
      load: vi.fn(() => Promise.reject(new Error('offline'))),
      save: vi.fn(() => Promise.reject(new Error('offline'))),
    }
    setup(store)
    await waitFor(() => {
      expect(store.load).toHaveBeenCalled()
    })
    expect(screen.getByTestId('lang')).toHaveTextContent('en')
    await userEvent.click(screen.getByRole('radio', { name: 'తెలుగు' }))
    await act(() => Promise.resolve())
    expect(screen.getByTestId('lang')).toHaveTextContent('te')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})
