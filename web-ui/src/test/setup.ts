import '@testing-library/jest-dom/vitest'
import { cleanup, configure } from '@testing-library/react'
import { afterEach, vi } from 'vitest'

// Lazy routes import the Firebase SDK; on a cold run (pre-push hook, CI) loading them can take
// longer than Testing Library's 1 s default, so `findBy…` waits up to 5 s before failing.
configure({ asyncUtilTimeout: 5000 })

// Unit tests never use the network: screens that read with fetch (the home page, CX-001) get a store injected,
// and anything else that reaches for fetch fails as if offline.
vi.stubGlobal('fetch', () => Promise.reject(new TypeError('No network in unit tests')))

afterEach(() => {
  cleanup()
})
