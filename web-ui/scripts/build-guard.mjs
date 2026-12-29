// Go-live P3 (G3): a production build must point at the real Firebase project. Without this, a build
// with a demo or missing project ID succeeds and only shows customers an error screen at runtime
// (src/firebase/config.ts). `vite build --mode check` (npm run build:check) builds the same bundle for
// CI and the tests, which are never deployed; the dev server and Vitest are never checked.

/**
 * Why this Vite run must stop, or undefined if it may go on.
 * @param {{ command: string, mode: string, projectId: string | undefined }} run
 * @returns {string | undefined}
 */
export function buildRefusal({ command, mode, projectId }) {
  if (command !== 'build' || mode !== 'production') return undefined
  const id = (projectId ?? '').trim()
  if (id && !id.startsWith('demo-')) return undefined
  return (
    `Refusing a production build for Firebase project '${id || '(none)'}'. Put the real project's web app ` +
    'config into web-ui/.env.production (git-ignored; docs/GO-LIVE.md). A build that is only checked, ' +
    'never deployed: npm run build:check.'
  )
}
