// Types for launch-data.mjs (used by the launch seed's tests).
type Doc = Record<string, unknown> & { id: string }

export declare const READY: boolean
export declare const settings: Record<string, unknown>
export declare const categories: Doc[]
export declare const services: Doc[]
export declare const packages: Doc[]
export declare const offers: { id: string; title: string; lastDay: string }[]
