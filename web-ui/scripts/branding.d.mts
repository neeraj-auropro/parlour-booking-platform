// Types for branding.mjs (used by tests/unit/branding.test.ts).
export interface Branding {
  name: string
  shortName: string
  themeColor: string
  backgroundColor: string
  iconFrom?: string
  iconTo?: string
  iconCentre?: string
}
type Brand = (text: string, b: Branding) => string

export declare function checkBranding(b: unknown): Branding
export declare function readBranding(): Branding
export declare const brandHtml: Brand
export declare const brandManifest: Brand
export declare const brandIcon: Brand
export declare const FILES: readonly (readonly [string, Brand])[]
