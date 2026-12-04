export interface ErrorContext {
  where: 'route' | 'app'
  path?: string
  componentStack?: string | null
}

/**
 * Records an unexpected error. For now it writes to the console (visible in the browser and in
 * CI logs); a remote error sink can be added here later without touching callers (FND-005).
 */
export function logError(error: unknown, context: ErrorContext): void {
  console.error('[parlour] unexpected error', context, error)
}
