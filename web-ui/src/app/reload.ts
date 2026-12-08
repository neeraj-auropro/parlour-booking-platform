/** Full page reload (separate so tests can observe it; jsdom cannot reload). */
export function reloadPage(): void {
  window.location.reload()
}

/**
 * Replaces the current page with `url` (full load, no history entry) — used after sign-out so
 * nothing from the session stays in memory and Back cannot return to it (ACC-002).
 */
export function replaceLocation(url: string): void {
  window.location.replace(url)
}

/**
 * True when a lazy chunk could not be loaded — usually because a new version was deployed and the
 * old chunk file no longer exists. Retrying the same import can never succeed; a reload fetches
 * the new version.
 */
export function isChunkLoadError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error)
  return /dynamically imported module|Importing a module script failed|Failed to fetch module|Unable to preload CSS/i.test(
    message,
  )
}
