import { useContext, useMemo, useState } from 'react'
import { Button } from '../ui'
import { browserPushBackend, PushBackendContext } from './pushBackend'
import { pushOffer, readChoice, saveChoice } from './pushChoice'

/**
 * NTF-003: asked once, right after a request (prototype `#booking-status` "Get notified" banner). iPhone Safari is
 * shown how to add the app first. An extra on the page: whatever she picks, nothing else changes (V-1).
 */
export function PushOffer() {
  const injected = useContext(PushBackendContext)
  const backend = useMemo(() => injected ?? browserPushBackend(), [injected])
  // Decided once when the page opens, so the card doesn't vanish mid-way while she answers.
  const [show] = useState(() =>
    pushOffer({ support: backend.support(), permission: backend.permission(), choice: readChoice() }),
  )
  const [step, setStep] = useState<'ask' | 'asking' | 'on' | 'off' | 'gone'>('ask')

  if (show === 'none' || step === 'gone') return null

  if (show === 'ios-install')
    return (
      <section
        aria-labelledby="push-ios-title"
        className="flex flex-col gap-2 rounded-card border border-line bg-info-soft p-4"
      >
        <h2 id="push-ios-title" className="font-semibold">
          Get notified on iPhone
        </h2>
        <p>iPhone sends app notifications only once the app is on your home screen:</p>
        <ol className="list-decimal pl-5">
          <li>Tap Share at the bottom of Safari.</li>
          <li>Choose Add to Home Screen.</li>
          <li>Open the app from your home screen, then turn on notifications.</li>
        </ol>
        <div>
          <Button
            variant="secondary"
            onClick={() => {
              saveChoice('no')
              setStep('gone')
            }}
          >
            Got it
          </Button>
        </div>
      </section>
    )

  if (step === 'on' || step === 'off')
    return (
      <p role="status" className="rounded-card border border-line bg-surface p-4">
        {step === 'on'
          ? 'Notifications are on.'
          : 'Notifications are off on this phone. Updates still show in the bell.'}
      </p>
    )

  return (
    <section
      aria-labelledby="push-offer-title"
      className="flex flex-col gap-2 rounded-card border border-line bg-success-soft p-4"
    >
      <h2 id="push-offer-title" className="font-semibold">
        Get notified when it&apos;s confirmed
      </h2>
      <p>
        We&apos;ll tell you on this phone when the parlour confirms, declines or suggests another time — even
        when the app is closed.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          disabled={step === 'asking'}
          onClick={() => {
            setStep('asking')
            void backend.request().then((answer) => {
              saveChoice(answer === 'granted' ? 'yes' : 'no')
              setStep(answer === 'granted' ? 'on' : 'off')
            })
          }}
        >
          Turn on
        </Button>
        <Button
          variant="secondary"
          disabled={step === 'asking'}
          onClick={() => {
            saveChoice('no')
            setStep('gone')
          }}
        >
          Not now
        </Button>
      </div>
    </section>
  )
}
