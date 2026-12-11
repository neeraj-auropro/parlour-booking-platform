// Types for sample-data.mjs (used by tests that check what the seed writes).
type Doc = Record<string, unknown>

export declare const settings: Doc
export declare const categories: Doc[]
export declare const services: Doc[]
export declare const packages: Doc[]
export declare const offers: Doc[]
export declare const slots: { id: string; holds: Record<string, { start: string; minutes: number }> }[]
