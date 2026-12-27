/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_USE_EMULATORS?: string
  readonly VITE_FIREBASE_API_KEY?: string
  readonly VITE_FIREBASE_AUTH_DOMAIN?: string
  readonly VITE_FIREBASE_PROJECT_ID?: string
  readonly VITE_FIREBASE_APP_ID?: string
  /** host:port of the emulators when this worktree moved them (scripts/ports.mjs); default 127.0.0.1:8080 / :9099 */
  readonly VITE_FIRESTORE_EMULATOR_HOST?: string
  readonly VITE_AUTH_EMULATOR_HOST?: string
}
