import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
import { devServer } from './scripts/ports.mjs'
import { serviceWorkerPlugin } from './sw/build.ts'

// A worktree that moved its ports (PARLOUR_PORT_BASE=<n>) gets its own dev and preview ports, and its dev
// server talks to its own emulators (scripts/ports.mjs). Builds and tests never see those addresses.
export default defineConfig(({ command }) => {
  const dev = devServer(command)
  Object.assign(process.env, dev.env)
  return {
    plugins: [react(), tailwindcss(), serviceWorkerPlugin()],
    ...(dev.server && { server: dev.server }),
    ...(dev.preview && { preview: dev.preview }),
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
  }
})
