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
  // the latest choice, for a read that answers after she already picked
  const latest = useRef({ lang, changedBy })
  useEffect(() => {
    latest.current = { lang, changedBy }
  }, [lang, changedBy])

  useEffect(() => {
    record.current = null
    if (!uid || !store) return
    let live = true
    store.load(uid).then(
      (r) => {
        if (!live) return
        record.current = { uid, exists: r.exists }
        const now = latest.current
        // she picked while it was reading: her pick wins and is saved; otherwise follow her record
        if (now.changedBy === 'user') {
          if (r.exists && r.language !== now.lang) store.save(uid, now.lang).catch(() => undefined)
        } else if (isLanguage(r.language) && r.language !== now.lang) setLanguage(r.language, 'record')
      },
      () => undefined,
    )
    return () => {
      live = false
    }
    // read once per session: a later change of hers must not re-read and undo itself
  }, [uid, store, setLanguage])

  useEffect(() => {
    if (changedBy !== 'user' || !uid || !store) return
    const known = record.current?.uid === uid ? record.current : null
    if (!known) return // still reading: the read saves her pick when it answers
    if (known.exists) {
      store.save(uid, lang).catch(() => undefined)
      return
    }
    // no record when she signed in, but she may have saved her details since (ACC-005): look again
    store.load(uid).then(
      (r) => {
        record.current = { uid, exists: r.exists }
        if (r.exists) store.save(uid, lang).catch(() => undefined)
      },
      () => undefined,
    )
  }, [lang, changedBy, uid, store])

  return null
}
