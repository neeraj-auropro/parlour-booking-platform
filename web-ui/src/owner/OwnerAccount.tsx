import { useContext, useState } from 'react'
import { reloadPage, replaceLocation } from '../app/reload'
import { AuthBackendContext } from '../auth/backend'
import { Button, Dialog } from '../ui'

/**
 * Owner Settings → Account (ACC-002). "Sign out" ends this session, clears cached data from the
 * phone and replaces the page, so Back cannot reopen admin screens. "Sign out everywhere" first moves
 * the session cut-off, which the rules enforce for every other phone (lost or borrowed).
 */
export function OwnerAccount() {
  const backend = useContext(AuthBackendContext)
  const [busy, setBusy] = useState<'one' | 'all' | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState('')
  const [needsReload, setNeedsReload] = useState(false)
  if (!backend) return null
  const auth = backend

  async function signOut(everywhere: boolean) {
    setBusy(everywhere ? 'all' : 'one')
    setError('')
    if (everywhere) {
      try {
        await auth.signOutEverywhere()
      } catch {
        // Nothing was written (or the queued write was dropped) and the data connection was shut
        // down, so the page must reload before trying again.
        setBusy(null)
        setConfirming(false)
        setNeedsReload(true)
        setError(
          "Couldn't reach the server, so no device was signed out. Check your connection and try again.",
        )
        return
      }
    }
    try {
      await auth.signOut()
    } catch {
      setBusy(null)
      setConfirming(false)
      setError("Couldn't sign out. Try again.")
      return
    }
    await auth.clearLocalData().catch(() => undefined)
    // "Everywhere" uses the listener's target too, so the two sign-outs on this phone agree.
    replaceLocation(everywhere ? '/owner?signedout=all' : '/owner')
  }

  return (
    <section
      aria-labelledby="owner-account"
      className="flex flex-col gap-3 rounded-card border border-line bg-surface p-4"
    >
      <h2 id="owner-account" className="font-heading text-title">
        Account
      </h2>
      {error && (
        <p role="alert" className="rounded-control bg-danger-soft p-3 text-danger">
          {error}
        </p>
      )}
      {needsReload && (
        <Button variant="primary" block onClick={reloadPage}>
          Reload and try again
        </Button>
      )}
      <Button
        variant="secondary"
        block
        loading={busy === 'one'}
        disabled={needsReload}
        onClick={() => void signOut(false)}
      >
        Sign out
      </Button>
      <Button
        variant="danger"
        block
        loading={busy === 'all'}
        disabled={needsReload}
        onClick={() => {
          setConfirming(true)
        }}
      >
        Sign out everywhere
      </Button>
      <Dialog
        open={confirming}
        title="Sign out on all devices?"
        onClose={() => {
          if (!busy) setConfirming(false)
        }}
      >
        <p className="text-muted">
          Every phone or computer signed in to the owner account — including this one — is signed out. Use
          this if a phone is lost or someone else used it.
        </p>
        <Button variant="danger" block loading={busy === 'all'} onClick={() => void signOut(true)}>
          Yes, sign out everywhere
        </Button>
        <Button
          variant="secondary"
          block
          disabled={busy !== null}
          onClick={() => {
            setConfirming(false)
          }}
        >
          Cancel
        </Button>
      </Dialog>
    </section>
  )
}
