import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
import { portsFor } from './scripts/ports.mjs'
import { serviceWorkerPlugin } from './sw/build.ts'

// A worktree that moved its ports (PARLOUR_PORT_BASE=<n>, scripts/ports.mjs) gets its own dev and preview
// ports, and its dev app talks to its own emulators. Unset (or `auto`, which only the emulator script
// resolves), nothing changes: Vite's own ports and the default emulator addresses.
const base = /^\s*\d+\s*$/.test(process.env.PARLOUR_PORT_BASE ?? '')
  ? Number(process.env.PARLOUR_PORT_BASE)
  : undefined
const moved = base === undefined ? undefined : portsFor(base)
if (moved) {
  process.env.VITE_FIRESTORE_EMULATOR_HOST ??= `127.0.0.1:${String(moved.firestore)}`
  process.env.VITE_AUTH_EMULATOR_HOST ??= `127.0.0.1:${String(moved.auth)}`
}

export default defineConfig({
  plugins: [react(), tailwindcss(), serviceWorkerPlugin()],
  ...(moved && {
    server: { port: moved.dev, strictPort: true },
    preview: { port: moved.preview, strictPort: true },
  }),
  build: {
    rolldownOptions: {
      output: {
        // Firebase is large; separate, long-cached chunks keep every chunk under 500 kB. They are
        // only reached from the lazy owner area (and later the booking flow), never the entry.
        codeSplitting: {
          groups: [
            {
              name(id: string) {
                if (/[\\/]@firebase[\\/]auth[\\/]/.test(id)) return 'firebase-auth'
                if (/[\\/]@firebase[\\/]firestore[\\/]/.test(id)) return 'firebase-firestore'
                if (/[\\/]node_modules[\\/](@firebase|firebase)[\\/]/.test(id)) return 'firebase-core'
                return null
              },
            },
          ],
        },
      },
    },
  },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}', 'tests/unit/**/*.test.ts'],
    setupFiles: ['src/test/setup.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/**/*.test.{ts,tsx}', 'src/main.tsx', 'src/vite-env.d.ts'],
      // CONTRIBUTING §3: at least 80% on new code.
      thresholds: { lines: 80, functions: 80, branches: 80, statements: 80 },
    },
  },
})
