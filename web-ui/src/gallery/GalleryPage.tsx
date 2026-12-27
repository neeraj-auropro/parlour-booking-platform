import { Gallery } from './Gallery'
import { PAIRS, PHOTOS } from './photos'

/** `/gallery` (CX-005, CX-006): the photos and before/after pairs committed in the repo (D-002). */
export default function GalleryPage() {
  return <Gallery photos={PHOTOS} pairs={PAIRS} />
}
