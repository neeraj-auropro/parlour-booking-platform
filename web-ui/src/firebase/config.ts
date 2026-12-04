// Firebase settings from the build environment (FND-006). Pure, so tests can feed any env.

export interface FirebaseEnv {
  DEV?: boolean
  PROD?: boolean
  VITE_USE_EMULATORS?: string
  VITE_FIREBASE_API_KEY?: string
  VITE_FIREBASE_AUTH_DOMAIN?: string
  VITE_FIREBASE_PROJECT_ID?: string
  VITE_FIREBASE_APP_ID?: string
}

export interface FirebaseSettings {
  options: { apiKey: string; authDomain: string; projectId: string; appId: string }
  /** Connect Auth and Firestore to the local emulators. Only ever true in development. */
  emulators: boolean
}

export function firebaseSettings(env: FirebaseEnv): FirebaseSettings {
  const options = {
    apiKey: env.VITE_FIREBASE_API_KEY ?? '',
    authDomain: env.VITE_FIREBASE_AUTH_DOMAIN ?? '',
    projectId: env.VITE_FIREBASE_PROJECT_ID ?? '',
    appId: env.VITE_FIREBASE_APP_ID ?? '',
  }
  if (env.PROD === true && (!options.projectId || options.projectId.startsWith('demo-'))) {
    throw new Error('Production needs a real Firebase project: set VITE_FIREBASE_* for the build.')
  }
  return { options, emulators: env.DEV === true && env.VITE_USE_EMULATORS === 'true' }
}
