import '@testing-library/jest-dom/vitest'
import { cleanup, configure } from '@testing-library/react'
import { afterEach } from 'vitest'

// Lazy routes import the Firebase SDK; on a cold run (pre-push hook, CI) loading them can take
// longer than Testing Library's 1 s default, so `findBy…` waits up to 5 s before failing.
configure({ asyncUtilTimeout: 5000 })

afterEach(() => {
  cleanup()
})
