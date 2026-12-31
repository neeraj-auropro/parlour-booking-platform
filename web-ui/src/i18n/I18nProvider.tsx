import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { initialLanguage, store } from './choose'
import type { Language } from './languages'
import { i18nFor, I18nContext, type ChangedBy, type I18n } from './useI18n'

/** For `<html lang>`: a part of the app holding its own language (FixedLanguage) while it is shown. */
interface HtmlLang {
  hold: (lang: Language) => void
  /** Gives `<html lang>` back to the customer's language. */
  release: () => void
}
const HtmlLangContext = createContext<HtmlLang | null>(null)

/**
 * LNG-001: the app's language, above the router, so every screen re-renders in place when it changes (AC-2: no
 * reload, nothing typed is lost). Starts in this phone's choice, then the browser's language (AC-1, AC-3); her
 * record is followed by LanguageSync once a session exists (AC-4). Keeps `<html lang>` in step (V-4).
 */
export function I18nProvider({ initial, children }: { initial?: Language; children: ReactNode }) {
  const [state, setState] = useState<{ lang: Language; by: ChangedBy }>(() => ({
    lang: initial ?? initialLanguage(),
    by: 'start',
  }))
  const chosen = useRef<Language>(state.lang)
  const fixed = useRef<Language | null>(null)
  const setLanguage = useCallback<I18n['setLanguage']>((lang, by = 'user') => {
    store(lang)
    setState({ lang, by })
  }, [])
  useEffect(() => {
    chosen.current = state.lang
    // a child's effects run before this one: an owner screen shown on a direct visit keeps its own language
    document.documentElement.lang = fixed.current ?? state.lang
  }, [state.lang])
  const value = useMemo(() => i18nFor(state.lang, setLanguage, state.by), [state, setLanguage])
  const html = useMemo<HtmlLang>(
    () => ({
      hold: (lang) => {
        fixed.current = lang
        document.documentElement.lang = lang
      },
      release: () => {
        fixed.current = null
        document.documentElement.lang = chosen.current
      },
    }),
    [],
  )
  return (
    <HtmlLangContext.Provider value={html}>
      <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
    </HtmlLangContext.Provider>
  )
}

/**
 * A part of the app that stays in one language whatever the customer chose: the owner area and owner sign-in are
 * English until LNG-003 (Q3). Sets `<html lang>` while shown and gives the customer's language back after.
 */
export function FixedLanguage({ lang, children }: { lang: Language; children: ReactNode }) {
  const html = useContext(HtmlLangContext)
  useEffect(() => {
    const before = document.documentElement.lang
    if (html) html.hold(lang)
    else document.documentElement.lang = lang
    return () => {
      if (html) html.release()
      else document.documentElement.lang = before
    }
  }, [lang, html])
  const value = useMemo(() => i18nFor(lang), [lang])
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}
