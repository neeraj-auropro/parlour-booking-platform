// Scaffold acceptance tests (FND-001): they drive the real npm/git/python commands, so they run
// in Node, one file at a time, with long timeouts. Kept out of `npm run check` on purpose:
// AC-1 runs `npm run check` itself and needs a full `npm ci`.
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/scaffold/**/*.test.ts'],
    fileParallelism: false,
    testTimeout: 600_000,
    hookTimeout: 600_000,
  },
})
