import { useState, useSyncExternalStore } from 'react'
import { BottomSheet, Button } from '../ui'
import { dismissInstall, promptInstall, useInstallOffer } from './install'

/**
 * Prototype `#home` "Add to home screen — open this app like any other. [Install]" (CX-013). Android: Install opens
 * Chrome's own install dialog (AC-1). iPhone Safari: Install shows the Share → Add to Home Screen steps (AC-2).
 * Not shown inside the installed app, when the browser offers no install, or for 14 days after "Not now".
 */
export function InstallBanner() {
  const offer = useInstallOffer()
  const [help, setHelp] = useState(false)
  if (!offer && !help) return null
  return (
    <>
      {offer && (
        <section
          aria-labelledby="install-title"
          className="flex flex-col gap-2 rounded-card bg-info-soft p-4 text-info"
        >
          <h2 id="install-title" className="font-semibold">
            Add to home screen
          </h2>
          <p>Open this app like any other, straight from your home screen.</p>
          <div className="flex flex-wrap gap-2">
            <Button
              onClick={() => {
                if (offer === 'prompt') void promptInstall()
                else setHelp(true)
              }}
            >
              Install
            </Button>
            <Button variant="ghost" onClick={dismissInstall}>
              Not now
            </Button>
          </div>
        </section>
      )}
      <BottomSheet
        open={help}
        title="Add to your home screen"
        onClose={() => {
          setHelp(false)
        }}
      >
        <ol className="flex list-decimal flex-col gap-2 pl-5">
          <li>Tap Share (the square with an arrow) at the bottom of Safari.</li>
          <li>Scroll down and tap Add to Home Screen.</li>
          <li>Tap Add. The app opens from your home screen like any other.</li>
        </ol>
        <Button
          block
          onClick={() => {
            setHelp(false)
          }}
        >
          Got it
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

/** V-1: while the phone is offline the app still opens (service worker) and says what needs internet. */
export function OfflineNotice() {
  const online = useSyncExternalStore(subscribeOnline, () => navigator.onLine)
  if (online) return null
  return (
    <p role="status" aria-label="Offline" className="rounded-control bg-warning-soft p-3 text-warning">
      You&apos;re offline. Booking needs internet — you can still look around.
    </p>
  )
}
