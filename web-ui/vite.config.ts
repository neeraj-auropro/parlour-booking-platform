import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
import { serviceWorkerPlugin } from './sw/build.ts'

export default defineConfig({
  plugins: [react(), tailwindcss(), serviceWorkerPlugin()],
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
