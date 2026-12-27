import manifest from './photos.generated.json'

/** One gallery photo as `tools/gallery.py` wrote it (CX-005, D-002): compressed WebP sizes, never the original. */
export interface Photo {
  id: string
  /** what the photo shows, for screen readers */
  alt: string
  category: string
  /** the original's size, for the aspect ratio */
  width: number
  height: number
  /** a tiny blurred WebP, inline, shown while the photo loads */
  preview: string
  /** the served sizes, smallest first */
  files: { width: number; src: string }[]
}

/** A served picture: its sizes and its inline preview. */
export interface Shot {
  preview: string
  files: { width: number; src: string }[]
}

/** A before/after pair (CX-006): both sides the same size, so they line up under the slider. */
export interface Pair {
  id: string
  alt: string
  category: string
  width: number
  height: number
  before: Shot
  after: Shot
}

export const PHOTOS: Photo[] = manifest.photos
export const PAIRS: Pair[] = manifest.pairs

/** Every size for the browser to choose from (`srcset`), so a phone downloads only what its screen needs (V-1). */
export const srcSet = (p: Shot) => p.files.map((f) => `${f.src} ${String(f.width)}w`).join(', ')

/** The file for a browser without `srcset`: the first at least `min` pixels wide, else the largest there is. */
export const fallbackSrc = (p: Shot, min: number) =>
  (p.files.find((f) => f.width >= min) ?? p.files[p.files.length - 1]).src

/** The categories present, in the order the photos (then the pairs) first use them. */
export const categoriesOf = (items: { category: string }[]) => [...new Set(items.map((p) => p.category))]
