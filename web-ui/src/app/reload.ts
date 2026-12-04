/** Full page reload (separate so tests can observe it; jsdom cannot reload). */
export function reloadPage(): void {
  window.location.reload()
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
