import { Gallery } from './Gallery'
import { PHOTOS } from './photos'

/** `/gallery` (CX-005): the photos committed in the repo (D-002). */
export default function GalleryPage() {
  return <Gallery photos={PHOTOS} />
}
