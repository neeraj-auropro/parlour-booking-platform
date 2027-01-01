import { useState, useSyncExternalStore } from 'react'
import { useI18n } from '../i18n/useI18n'
import { BottomSheet, Button } from '../ui'
import { dismissInstall, promptInstall, useInstallOffer } from './install'

/**
 * Only Safari can add to the iPhone home screen; Chrome, Firefox, Edge and in-app browsers (Instagram, Facebook,
 * Google) on iPhone cannot, so their steps start with opening Safari.
 */
function isSafari(ua: string): boolean {
  return /Safari\//.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS|GSA\/|FBAN|FBAV|Instagram|Line\//.test(ua)
}

/**
 * Prototype `#home` "Add to home screen — open this app like any other. [Install]" (CX-013). Android: Install opens
 * Chrome's own install dialog (AC-1). iPhone Safari: Install shows the Share → Add to Home Screen steps (AC-2).
 * Not shown inside the installed app, when the browser offers no install, or for 14 days after "Not now".
 */
export function InstallBanner() {
  const { t } = useI18n()
  const offer = useInstallOffer()
  const [help, setHelp] = useState(false)
  const safari = isSafari(navigator.userAgent)
  if (!offer && !help) return null
  return (
    <>
      {offer && (
        <section
          aria-labelledby="install-title"
          className="flex flex-col gap-2 rounded-card bg-info-soft p-4 text-info"
        >
          <h2 id="install-title" className="font-semibold">
            {t('install.title')}
          </h2>
          <p>{t('install.text')}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              onClick={() => {
                if (offer === 'prompt') void promptInstall()
                else setHelp(true)
              }}
            >
              {t('install.install')}
            </Button>
            <Button variant="ghost" onClick={dismissInstall}>
              {t('install.notNow')}
            </Button>
          </div>
        </section>
      )}
      <BottomSheet
        open={help}
        title={t('install.help.title')}
        onClose={() => {
          setHelp(false)
        }}
      >
        <ol className="flex list-decimal flex-col gap-2 pl-5">
          {!safari && <li>{t('install.help.openSafari')}</li>}
          <li>{t('install.help.share')}</li>
          <li>{t('install.help.addToHome')}</li>
          <li>{t('install.help.add')}</li>
        </ol>
        <Button
          block
          onClick={() => {
            setHelp(false)
          }}
        >
          {t('common.gotIt')}
        </Button>
      </BottomSheet>
    </>
  )
}

const subscribeOnline = (cb: () => void) => {
  window.addEventListener('online', cb)
  window.addEventListener('offline', cb)
  return () => {
    window.removeEventListener('online', cb)
    window.removeEventListener('offline', cb)
  }
}

/**
 * V-1: while the phone is offline the app still opens (service worker) and says what needs internet. The live region
 * is always in the page (empty while online), so screen readers announce the message when it appears.
 */
export function OfflineNotice() {
  const { t } = useI18n()
  const online = useSyncExternalStore(subscribeOnline, () => navigator.onLine)
  return (
    <div aria-live="polite" data-testid="offline-notice">
      {!online && <p className="rounded-control bg-warning-soft p-3 text-warning">{t('error.offline')}</p>}
    </div>
  )
}
