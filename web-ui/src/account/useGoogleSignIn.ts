import { useState } from 'react'
import type { AuthBackend, GoogleSignIn } from '../auth/backend'
import type { CustomerStore } from '../booking/customerStore'
import type { MessageKey } from '../i18n/catalogue'
import type { Params } from '../i18n/translate'

const CLOSED = new Set(['auth/popup-closed-by-user', 'auth/cancelled-popup-request', 'auth/user-cancelled'])

/** A message to show, kept as a key so it follows a language change while on screen (LNG-002). */
export interface FlowMessage {
  key: MessageKey
  params?: Params
}

export interface GoogleFlow {
  busy: boolean
  notice: FlowMessage | null
  error: FlowMessage | null
  confirm: { uid: string; name: string; phone: string } | null
  /** Her Google account already exists; switching would leave this phone's guest bookings (C-014). */
  existing: boolean
  start: () => Promise<GoogleSignIn | null>
  switchToExisting: () => Promise<GoogleSignIn | null>
  stayGuest: () => void
  answer: (mine: boolean) => Promise<string | null>
}

/**
 * "Continue with Google" (ACC-004). After a guest session on this phone was upgraded (same uid), she
 * is asked to confirm the number from her guest details; "Yes" saves them as an account. Bookings are
 * never linked by number alone (C-012, option 1). A closed pop-up changes nothing (V-1).
 */
export function useGoogleSignIn(
  auth: AuthBackend,
  store: CustomerStore,
  onSignedIn?: (result: GoogleSignIn) => void,
): GoogleFlow {
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<FlowMessage | null>(null)
  const [error, setError] = useState<FlowMessage | null>(null)
  const [confirm, setConfirm] = useState<GoogleFlow['confirm']>(null)
  const [existing, setExisting] = useState(false)

  function fail(e: unknown) {
    const code = (e as { code?: string }).code ?? ''
    if (CLOSED.has(code)) setNotice({ key: 'signIn.cancelled' })
    else if (code === 'auth/credential-already-in-use') setExisting(true)
    else if (code === 'auth/popup-blocked') setError({ key: 'signIn.popupBlocked' })
    else if (code === 'auth/account-exists-with-different-credential')
      setError({ key: 'signIn.passwordAccount' })
    else setError({ key: 'signIn.failed' })
  }

  function signedIn(result: GoogleSignIn) {
    const name = result.displayName ?? result.user.email
    setNotice(name ? { key: 'signIn.signedInAs', params: { name } } : { key: 'signIn.signedInAsAccount' })
    onSignedIn?.(result)
  }

  async function start() {
    setBusy(true)
    setNotice(null)
    setError(null)
    setExisting(false)
    try {
      const result = await auth.signInWithGoogle()
      signedIn(result)
      if (result.linked) {
        const saved = await store.loadDetails(result.user.uid).catch(() => null)
        if (saved?.phone && saved.guest)
          setConfirm({
            uid: result.user.uid,
            name: saved.name ?? result.displayName ?? '',
            phone: saved.phone,
          })
      }
      return result
    } catch (e) {
      fail(e)
      return null
    } finally {
      setBusy(false)
    }
  }

  async function switchToExisting() {
    setBusy(true)
    setError(null)
    try {
      const result = await auth.continueWithExistingGoogle()
      setExisting(false)
      signedIn(result)
      return result
    } catch (e) {
      setExisting(false)
      fail(e)
      return null
    } finally {
      setBusy(false)
    }
  }

  function stayGuest() {
    setExisting(false)
    setNotice({ key: 'signIn.stillGuest' })
  }

  async function answer(mine: boolean) {
    const c = confirm
    if (!c) return null
    if (!mine) {
      setConfirm(null)
      return null
    }
    setBusy(true)
    try {
      await store.saveDetails(c.uid, { name: c.name, phone: c.phone, guest: false })
      setConfirm(null)
      setNotice({ key: 'signIn.linked' })
      return c.phone
    } catch {
      setError({ key: 'signIn.confirmNumber.saveFailed' })
      return null
    } finally {
      setBusy(false)
    }
  }

  return { busy, notice, error, confirm, existing, start, switchToExisting, stayGuest, answer }
}
