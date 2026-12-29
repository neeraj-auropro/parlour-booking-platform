// Types for launch-seed.mjs (used by its tests).
export interface Options {
  project: string
  emulator: boolean
  force: boolean
  dryRun: boolean
  tokenCheck: boolean
  data: string | undefined
}
export interface RestValue {
  nullValue?: null
  booleanValue?: boolean
  integerValue?: string
  doubleValue?: number
  stringValue?: string
  timestampValue?: string
  arrayValue?: { values?: RestValue[] }
  mapValue?: { fields?: Record<string, RestValue> }
}
export interface Write {
  update: { name: string; fields: Record<string, RestValue> }
  currentDocument?: { exists: boolean }
}

export declare function parseArgs(argv: string[]): Options
export declare function targetRefusal(t: {
  project: string
  emulator: boolean
  ready: boolean
}): string | undefined
export declare function checkLaunchData(data: unknown, now: Date): string[]
export declare function toValue(v: unknown): RestValue
export declare function toWrites(data: unknown, root: string, opts: { force: boolean }): Write[]
