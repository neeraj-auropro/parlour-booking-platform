import { initializeApp, type FirebaseApp } from 'firebase/app'
import { connectAuthEmulator, getAuth, type Auth } from 'firebase/auth'
import { connectFirestoreEmulator, getFirestore, type Firestore } from 'firebase/firestore'
import { firebaseSettings } from './config'

export interface FirebaseServices {
  app: FirebaseApp
  auth: Auth
  db: Firestore
}

let services: FirebaseServices | undefined

/** Firebase, initialised on first use from the build environment (FND-006). */
export function getFirebase(): FirebaseServices {
  if (services) return services
  const settings = firebaseSettings(import.meta.env)
  const app = initializeApp(settings.options)
  const auth = getAuth(app)
  const db = getFirestore(app)
  // `import.meta.env.DEV` is replaced with `false` in production builds, so this whole block —
  // and the emulator addresses — is removed from what users download (AC-2).
  if (import.meta.env.DEV && settings.emulators) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
    connectFirestoreEmulator(db, '127.0.0.1', 8080)
  }
  services = { app, auth, db }
  return services
}
