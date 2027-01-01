import { useContext, useEffect, useMemo, useRef, useState } from 'react'
import { useI18n } from '../i18n/useI18n'
import { Button } from '../ui'
import { browserPushBackend, PushBackendContext } from './pushBackend'
import { PAGE_TITLE_ID, pushOffer, readChoice, saveChoice } from './pushChoice'

const focusPageTitle = () => {
  document.getElementById(PAGE_TITLE_ID)?.focus()
}

/**
 * NTF-003: asked once, right after a request (prototype `#booking-status` "Get notified" banner). iPhone Safari is
 * shown how to add the app first. An extra on the page: whatever she picks, nothing else changes (V-1).
 * It only asks the browser for permission; registering this phone for pushes comes with sending them (C-061).
 */
export function PushOffer() {
  const { t } = useI18n()
  const injected = useContext(PushBackendContext)
  const backend = useMemo(() => injected ?? browserPushBackend(), [injected])
  // Decided once when the page opens, so the card doesn't vanish mid-way while she answers.
  const [show] = useState(() =>
    pushOffer({ support: backend.support(), permission: backend.permission(), choice: readChoice() }),
  )
  const [step, setStep] = useState<'ask' | 'asking' | 'on' | 'off' | 'gone'>('ask')
  // A browser prompt can stay open (or be ignored); "Not now" still works meanwhile, and a late answer is ignored.
  const closed = useRef(false)
  const result = useRef<HTMLParagraphElement>(null)
  useEffect(() => {
    if (step === 'on' || step === 'off') result.current?.focus()
  }, [step])

  const close = () => {
    closed.current = true
    saveChoice('no')
    setStep('gone')
    focusPageTitle()
  }

  if (show === 'none' || step === 'gone') return null

  if (show === 'ios-install')
    return (
      <section
        aria-labelledby="push-ios-title"
        className="flex flex-col gap-2 rounded-card border border-line bg-info-soft p-4"
      >
        <h2 id="push-ios-title" className="font-semibold">
          {t('push.ios.title')}
        </h2>
        <p>{t('push.ios.intro')}</p>
        <ol className="list-decimal pl-5">
          <li>{t('push.ios.step1')}</li>
          <li>{t('push.ios.step2')}</li>
          <li>{t('push.ios.step3')}</li>
        </ol>
        <div>
          <Button variant="secondary" onClick={close}>
            {t('common.gotIt')}
          </Button>
        </div>
      </section>
    )

  if (step === 'on' || step === 'off')
    return (
      <p ref={result} tabIndex={-1} role="status" className="rounded-card border border-line bg-surface p-4">
        {t(step === 'on' ? 'push.allowed' : 'push.blocked')}
      </p>
    )

  return (
    <section
      aria-labelledby="push-offer-title"
      className="flex flex-col gap-2 rounded-card border border-line bg-success-soft p-4"
    >
      <h2 id="push-offer-title" className="font-semibold">
        {t('push.offer.title')}
      </h2>
      <p>{t('push.offer.text')}</p>
      <div className="flex flex-wrap gap-2">
        <Button
          disabled={step === 'asking'}
          onClick={() => {
            setStep('asking')
            void backend.request().then((answer) => {
              if (closed.current) return
              saveChoice(answer === 'granted' ? 'yes' : 'no')
              setStep(answer === 'granted' ? 'on' : 'off')
            })
          }}
        >
          {t('push.turnOn')}
        </Button>
        <Button variant="secondary" onClick={close}>
          {t('push.notNow')}
        </Button>
      </div>
    </section>
  )
}
