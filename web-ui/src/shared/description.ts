/** A service's description when it is text with something in it (CX-002, C-079); otherwise none. */
export function descriptionOf(value: unknown): { description?: string } {
  return typeof value === 'string' && value.trim() ? { description: value } : {}
}
