import { useState } from 'react'
import type { AuthBackend, GoogleSignIn } from '../auth/backend'
import type { CustomerStore } from '../booking/customerStore'

const CLOSED = new Set(['auth/popup-closed-by-user', 'auth/cancelled-popup-request', 'auth/user-cancelled'])

export interface GoogleFlow {
  busy: boolean
  notice: string
  error: string
  confirm: { uid: string; name: string; phone: string } | null
  start: () => Promise<GoogleSignIn | null>
  answer: (mine: boolean) => Promise<string | null>
}

/**
 * "Continue with Google" (ACC-004). After a guest session on this phone was upgraded (same uid), she
 * is asked to confirm the number from her guest details; "Yes" saves them as an account. Bookings are
 * never linked by number alone (C-012, option 1). A closed pop-up changes nothing (V-1).
 */
export function useGoogleSignIn(auth: AuthBackend, store: CustomerStore): GoogleFlow {
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [confirm, setConfirm] = useState<GoogleFlow['confirm']>(null)

  async function start() {
    setBusy(true)
    setNotice('')
    setError('')
    try {
      const result = await auth.signInWithGoogle()
      setNotice(`Signed in as ${result.displayName ?? result.user.email ?? 'your Google account'}`)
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
      const code = (e as { code?: string }).code ?? ''
      if (CLOSED.has(code)) setNotice('Sign-in was cancelled.')
      else if (code === 'auth/popup-blocked')
        setError('Your browser blocked the Google window. Allow pop-ups for this site and try again.')
      else setError("Couldn't sign in. Check your connection and try again.")
      return null
    } finally {
      setBusy(false)
    }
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
      setNotice('Your earlier bookings are in your account.')
      return c.phone
    } catch {
      setError("Couldn't save your number. Check your connection and try again.")
      return null
    } finally {
      setBusy(false)
    }
  }

  return { busy, notice, error, confirm, start, answer }
}
