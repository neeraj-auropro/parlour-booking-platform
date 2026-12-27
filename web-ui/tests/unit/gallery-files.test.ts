// @vitest-environment node
// CX-005 V-1: the gallery is served as compressed WebP files sized for screens, never the original photos. Reads the
// real committed files: the generated manifest, every file it lists, and everything else under public/.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const PUBLIC = path.join(WEB, 'public')
const MANIFEST = path.join(WEB, 'src', 'gallery', 'photos.generated.json')
const WIDTHS = [360, 720, 1080, 1600]
const KB = 1024
const BUDGET = { smallest: 45 * KB, any: 300 * KB, preview: 1 * KB }

interface Shot {
  preview: string
  files: { width: number; src: string }[]
}
interface Manifest {
  photos: (Shot & { id: string; alt: string; category: string; width: number; height: number })[]
  pairs: {
    id: string
    alt: string
    category: string
    width: number
    height: number
    before: Shot
    after: Shot
  }[]
}

const manifest = (): Manifest => JSON.parse(readFileSync(MANIFEST, 'utf8')) as Manifest
/** Every served picture: gallery photos (CX-005) and both sides of each before/after pair (CX-006). */
const pictures = () => {
  const m = manifest()
  return [
    ...m.photos,
    ...m.pairs.flatMap((p) => [
      {
        ...p.before,
        id: `${p.id}-before`,
        alt: p.alt,
        category: p.category,
        width: p.width,
        height: p.height,
      },
      { ...p.after, id: `${p.id}-after`, alt: p.alt, category: p.category, width: p.width, height: p.height },
    ]),
  ]
}

/** Width and height from a WebP file's header (lossy VP8, lossless VP8L or extended VP8X). */
function webpSize(b: Buffer): { width: number; height: number } {
  expect(b.toString('ascii', 0, 4)).toBe('RIFF')
  expect(b.toString('ascii', 8, 12)).toBe('WEBP')
  const chunk = b.toString('ascii', 12, 16)
  if (chunk === 'VP8 ') return { width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff }
  if (chunk === 'VP8L') {
    return {
      width: 1 + (((b[22] & 0x3f) << 8) | b[21]),
      height: 1 + (((b[24] & 0x0f) << 10) | (b[23] << 2) | ((b[22] & 0xc0) >> 6)),
    }
  }
  if (chunk === 'VP8X') return { width: 1 + b.readUIntLE(24, 3), height: 1 + b.readUIntLE(27, 3) }
  throw new Error(`not a WebP image chunk: ${chunk}`)
}

function walk(dir: string): string[] {
  if (!existsSync(dir)) return []
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)],
  )
}

describe('CX-006 before/after files', () => {
  it('AC-1: there are before/after pairs, and the two sides of each are exactly the same size so they line up', () => {
    const { pairs } = manifest()
    expect(pairs.length).toBeGreaterThanOrEqual(1)
    for (const p of pairs) {
      expect(p.alt.trim(), p.id).not.toBe('')
      expect(
        p.before.files.map((f) => f.width),
        p.id,
      ).toEqual(p.after.files.map((f) => f.width))
      p.before.files.forEach((f, i) => {
        const b = webpSize(readFileSync(path.join(PUBLIC, f.src)))
        const a = webpSize(readFileSync(path.join(PUBLIC, p.after.files[i].src)))
        expect(a, f.src).toEqual(b)
      })
    }
  })
})

describe('CX-005 gallery files', () => {
  it('V-1: there are gallery photos, each with a description, category and tiny inline preview', () => {
    const { photos } = manifest()
    expect(photos.length).toBeGreaterThanOrEqual(6)
    for (const p of photos) {
      expect(p.alt.trim(), p.id).not.toBe('')
      expect(p.category.trim(), p.id).not.toBe('')
      expect(p.preview, p.id).toMatch(/^data:image\/webp;base64,/)
      expect(p.preview.length, `${p.id} preview`).toBeLessThanOrEqual(BUDGET.preview)
    }
  })

  it('V-1: every photo is served as WebP at screen widths, each file the width it claims and no wider than 1600 px', () => {
    for (const p of pictures()) {
      const widths = p.files.map((f) => f.width)
      // the usual widths, smallest first, never upscaled beyond the original
      expect(widths, p.id).toEqual(WIDTHS.filter((w) => w <= p.width).concat(p.width < 360 ? [p.width] : []))
      for (const f of p.files) {
        expect(f.src, p.id).toMatch(new RegExp(`^/gallery/${p.id}-${String(f.width)}-[0-9a-f]{8}\\.webp$`))
        const file = path.join(PUBLIC, f.src)
        expect(existsSync(file), f.src).toBe(true)
        const size = webpSize(readFileSync(file))
        expect(size.width, f.src).toBe(f.width)
        expect(Math.abs(size.height - Math.round((f.width * p.height) / p.width)), f.src).toBeLessThanOrEqual(
          1,
        )
      }
    }
  })

  it('V-1: no served file carries camera metadata (EXIF, XMP: where GPS lives) or a colour profile', () => {
    for (const p of pictures()) {
      for (const f of p.files) {
        const b = readFileSync(path.join(PUBLIC, f.src))
        const chunks: string[] = []
        for (
          let at = 12;
          at + 8 <= b.length;
          at += 8 + b.readUInt32LE(at + 4) + (b.readUInt32LE(at + 4) % 2)
        ) {
          chunks.push(b.toString('ascii', at, at + 4))
        }
        expect(chunks.length, f.src).toBeGreaterThan(0)
        expect(
          chunks.filter((c) => ['EXIF', 'XMP ', 'ICCP'].includes(c)),
          f.src,
        ).toEqual([])
      }
    }
  })

  it('V-1: the files are compressed — the phone-grid size within 45 KB, any size within 300 KB', () => {
    for (const p of pictures()) {
      p.files.forEach((f, i) => {
        const bytes = statSync(path.join(PUBLIC, f.src)).size
        expect(bytes, f.src).toBeLessThanOrEqual(i === 0 ? BUDGET.smallest : BUDGET.any)
      })
    }
  })

  it('V-1: nothing else is served from the gallery folder, and no camera original (JPEG/HEIC) or file over 300 KB anywhere in public/', () => {
    const listed = new Set(pictures().flatMap((p) => p.files.map((f) => path.join(PUBLIC, f.src))))
    const served = walk(path.join(PUBLIC, 'gallery'))
    expect(served.filter((f) => !listed.has(f))).toEqual([])
    const originals = walk(PUBLIC).filter(
      (f) => /\.(jpe?g|heic|heif|tiff?|bmp)$/i.test(f) || statSync(f).size > BUDGET.any,
    )
    expect(originals).toEqual([])
  })
})
