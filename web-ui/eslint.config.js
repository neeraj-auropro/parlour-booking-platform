// ESLint flat config. Type-aware strict rules for TypeScript; plain recommended rules for this
// JS file. eslint-config-prettier is last so formatting is left entirely to Prettier.
import js from '@eslint/js'
import { defineConfig, globalIgnores } from 'eslint/config'
import prettier from 'eslint-config-prettier'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import globals from 'globals'
import tseslint from 'typescript-eslint'

export default defineConfig([
  globalIgnores(['dist', 'coverage']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.strictTypeChecked,
      reactHooks.configs.flat['recommended-latest'],
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      ecmaVersion: 2023,
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      // V-1: `any` is an error, never a warning. Stated explicitly so a preset change can't relax it.
      '@typescript-eslint/no-explicit-any': 'error',
    },
  },
  // Browser globals for the app; Node globals only for code that runs in Node (matches tsconfig.*.json).
  { files: ['src/**/*.{ts,tsx}'], languageOptions: { globals: globals.browser } },
  {
    files: ['tests/**/*.ts', 'e2e/**/*.ts', '*.config.ts', 'sw/build.ts'],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['**/*.js'],
    extends: [js.configs.recommended],
    languageOptions: { globals: globals.node },
  },
  // CX-013: the service worker runs in the browser's worker scope (self, caches, clients), not in Node.
  { files: ['sw/sw.js'], languageOptions: { globals: globals.serviceworker } },
  prettier,
])
