import { useContext, useEffect, useMemo, useRef } from 'react'
import { useSessionUid } from '../notifications/useSessionUid'
import { firebaseLanguageStore } from './firebaseLanguageStore'
import { isLanguage } from './languages'
import { LanguageStoreContext, type LanguageStore } from './languageStore'
import { useI18n } from './useI18n'

/**
 * LNG-001 AC-4: her language follows her to another phone. Once a session exists it reads customers/{uid}; a valid
 * `language` there that differs switches the app (and this phone). When she changes the language and has a record,
 * the record gets it. No record → this phone only. Failures change nothing on screen and show nothing (a
 * preference, market practice): the next change, or the next session, tries again.
 * Its own lazy chunk (CustomerLayout), so the home page never waits for Firebase (CX-001).
 */
export default function LanguageSync() {
  const injected = useContext(LanguageStoreContext)
  const store = useMemo<LanguageStore | null>(() => {
    try {
      return injected ?? firebaseLanguageStore()
    } catch {
      return null // Firebase could not start: the phone's choice is all there is
    }
  }, [injected])
  const uid = useSessionUid()
  const { lang, changedBy, setLanguage } = useI18n()
  // whether her record exists, once read for this uid
  const record = useRef<{ uid: string; exists: boolean } | null>(null)
  // the latest choice and session, for answers that arrive later
  const latest = useRef({ lang, uid })
  useEffect(() => {
    latest.current = { lang, uid }
  }, [lang, uid])
  // the session she was in when she last picked: a pick wins over a record only for that same session (V-2), so a
  // pick made before someone else signs in on this phone never overwrites that person's record
  const pickedIn = useRef<string | null | undefined>(undefined)
  // the newest look-again, so out-of-order answers to quick repeated taps can't save an older choice
  const lookAgain = useRef(0)

  useEffect(() => {
    record.current = null
    if (!uid || !store) return
    let live = true
    store.load(uid).then(
      (r) => {
        if (!live) return
        record.current = { uid, exists: r.exists }
        const now = latest.current.lang
        // she picked in this session while it was reading: her pick wins and is saved; otherwise follow her record
        if (pickedIn.current === uid) {
          if (r.exists && r.language !== now) store.save(uid, now).catch(() => undefined)
        } else if (isLanguage(r.language) && r.language !== now) setLanguage(r.language, 'record')
      },
      () => undefined,
    )
    return () => {
      live = false
    }
    // read once per session: a later change of hers must not re-read and undo itself
  }, [uid, store, setLanguage])

  useEffect(() => {
    if (changedBy !== 'user' || !store) return
    const who = latest.current.uid
    pickedIn.current = who ?? null
    if (!who) return
    const known = record.current?.uid === who ? record.current : null
    if (!known) return // still reading: the read saves her pick when it answers
    if (known.exists) {
      store.save(who, lang).catch(() => undefined)
      return
    }
    // no record when she signed in, but she may have saved her details since (ACC-005): look again
    const ask = ++lookAgain.current
    store.load(who).then(
      (r) => {
        if (ask !== lookAgain.current || latest.current.uid !== who) return
        record.current = { uid: who, exists: r.exists }
        if (r.exists) store.save(who, latest.current.lang).catch(() => undefined)
      },
      () => undefined,
    )
    // only her own changes (lang, changedBy) count; a new session is handled by the read above
  }, [lang, changedBy, store])

  return null
}
