// Firestore rules and emulator tests (FND-006/007). Run inside the emulators:
//   npm run test:rules   (firebase emulators:exec … "vitest run --config vitest.rules.config.ts")
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/rules/**/*.test.ts'],
    fileParallelism: false,
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
})
