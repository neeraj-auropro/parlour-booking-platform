// Firestore REST values as plain values, without the Firebase SDK: the home page (CX-001) and the Worker's morning
// summary (NTF-006) read documents over REST.
type RestValue = Record<string, unknown>

/** A Firestore REST value (`{ stringValue: 'x' }`, `{ mapValue: { fields } }`, …) as a plain value. */
function plain(v: unknown): unknown {
  if (!v || typeof v !== 'object') return null
  const r = v as RestValue
  if ('stringValue' in r) return r.stringValue
  if ('integerValue' in r) return Number(r.integerValue)
  if ('doubleValue' in r) return Number(r.doubleValue)
  if ('booleanValue' in r) return r.booleanValue
  if ('mapValue' in r) return fromRest(((r.mapValue as RestValue | null)?.fields ?? {}) as RestValue)
  if ('arrayValue' in r) {
    const values = (r.arrayValue as RestValue | null)?.values
    return Array.isArray(values) ? values.map(plain) : []
  }
  return null
}

/** A REST document's `fields` as plain values. */
export function fromRest(fields: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, plain(v)]))
}
