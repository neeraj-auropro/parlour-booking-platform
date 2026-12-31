import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { LANGUAGES, NATIVE_NAME, type Language } from './languages'
import { useI18n } from './useI18n'

const OPTION =
  'flex min-h-tap w-full items-center rounded-control px-3 text-left focus-visible:outline-2 focus-visible:outline-primary'

function Globe() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden="true"
      className="size-5"
    >
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3c3 3.5 3 14.5 0 18M12 3c-3 3.5-3 14.5 0 18" />
    </svg>
  )
}

/**
 * LNG-001 AC-2 (C-082): the header button, left of the bell on customer screens. A 44 px pill with the current
 * language's own name; it opens a menu of the languages, each named in its own script with `lang`, so a screen
 * reader says it right. A pick changes every screen at once; Escape or a pick closes it and focus goes back.
 */
export function LanguageButton() {
  const { lang, setLanguage, t } = useI18n()
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const items = useRef<(HTMLButtonElement | null)[]>([])
  const menuId = useId()

  useEffect(() => {
    if (open) items.current[LANGUAGES.indexOf(lang)]?.focus()
  }, [open, lang])

  const close = () => {
    setOpen(false)
    button.current?.focus()
  }
  const pick = (l: Language) => {
    setLanguage(l)
    close()
  }
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const at = items.current.findIndex((el) => el === document.activeElement)
    const move = (to: number) => {
      e.preventDefault()
      items.current[(to + LANGUAGES.length) % LANGUAGES.length]?.focus()
    }
    if (e.key === 'Escape') {
      e.preventDefault()
      close()
    } else if (e.key === 'ArrowDown') move(at + 1)
    else if (e.key === 'ArrowUp') move(at - 1)
    else if (e.key === 'Home') move(0)
    else if (e.key === 'End') move(LANGUAGES.length - 1)
    else if (e.key === 'Tab') {
      // the focused item goes away with the menu: give focus back to the button rather than lose it
      e.preventDefault()
      close()
    }
  }

  return (
    <div className="relative">
      <button
        ref={button}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={t('lang.buttonLabel', { name: NATIVE_NAME[lang] })}
        onClick={() => {
          setOpen((o) => !o)
        }}
        className="inline-flex min-h-tap shrink-0 items-center gap-2 rounded-round border border-line bg-surface px-4 font-semibold whitespace-nowrap text-ink focus-visible:outline-2 focus-visible:outline-primary"
      >
        <Globe />
        <span lang={lang}>{NATIVE_NAME[lang]}</span>
      </button>
      {open && (
        <>
          {/* a tap outside closes the menu, like any phone menu */}
          <div
            aria-hidden="true"
            className="fixed inset-0 z-40"
            onClick={() => {
              setOpen(false)
            }}
          />
          <div
            id={menuId}
            role="menu"
            aria-label={t('lang.menuLabel')}
            onKeyDown={onKey}
            className="absolute right-0 z-50 mt-1 flex min-w-40 flex-col rounded-card border border-line bg-surface p-1 shadow-card"
          >
            {LANGUAGES.map((l, i) => (
              <button
                key={l}
                ref={(el) => {
                  items.current[i] = el
                }}
                type="button"
                role="menuitemradio"
                aria-checked={l === lang}
                lang={l}
                tabIndex={-1}
                onClick={() => {
                  pick(l)
                }}
                className={`${OPTION} ${l === lang ? 'font-semibold text-primary' : 'text-ink'}`}
              >
                {NATIVE_NAME[l]}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  )
}

/** LNG-001 AC-2: the "Language" row on the Me tab (signed in or not); a pick applies at once. */
export function LanguageRow() {
  const { lang, setLanguage, t } = useI18n()
  const labelId = useId()
  return (
    <div className="flex flex-col gap-2">
      <p id={labelId} className="font-semibold">
        {t('lang.rowLabel')}
      </p>
      <div role="radiogroup" aria-labelledby={labelId} className="flex gap-2">
        {LANGUAGES.map((l) => (
          <label
            key={l}
            lang={l}
            className={`flex min-h-tap flex-1 cursor-pointer items-center justify-center gap-2 rounded-round border px-4 has-focus-visible:outline-2 has-focus-visible:outline-primary ${
              l === lang ? 'border-primary font-semibold text-primary' : 'border-line text-ink'
            }`}
          >
            <input
              type="radio"
              name={labelId}
              value={l}
              checked={l === lang}
              onChange={() => {
                setLanguage(l)
              }}
              className="sr-only"
            />
            {NATIVE_NAME[l]}
          </label>
        ))}
      </div>
    </div>
  )
}
