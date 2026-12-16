// Client-side photo handling for the practice log: downscale to at most 1600 px on the longest side and re-encode as
// JPEG (quality about 0.85) through a canvas. Re-encoding drops EXIF (location, camera, time); the orientation is applied first.
import { PHOTO_JPEG_QUALITY, PHOTO_MAX_EDGE, fitWithin } from '../../../../shared/practiceLog'

const MAX_BYTES = 8 * 1024 * 1024
export const dataUrlBytes = (url: string): number => Math.floor(((url.length - (url.indexOf(',') + 1)) * 3) / 4)

async function decode(file: Blob): Promise<{ source: CanvasImageSource; width: number; height: number; close(): void }> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' })
      return { source: bmp, width: bmp.width, height: bmp.height, close: () => bmp.close() }
    } catch {
      /* fall through to <img> */
    }
  }
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.decoding = 'async'
    await new Promise<void>((res, rej) => { img.onload = () => res(); img.onerror = () => rej(new Error('That file is not an image the app can read.')); img.src = url })
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, close: () => undefined }
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** A JPEG data URL, longest side at most 1600 px. Throws a readable error for anything that is not a readable image. */
export async function downscalePhoto(file: Blob): Promise<string> {
  if (!/^image\//.test(file.type) && file.type !== '') throw new Error('Only image files can be added.')
  const d = await decode(file)
  try {
    const { width, height } = fitWithin(d.width, d.height, PHOTO_MAX_EDGE)
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const g = canvas.getContext('2d')
    if (!g) throw new Error('This browser cannot resize photos.')
    g.fillStyle = '#ffffff' // transparent PNGs become white, not black
    g.fillRect(0, 0, width, height)
    g.imageSmoothingQuality = 'high'
    g.drawImage(d.source, 0, 0, width, height)
    let url = canvas.toDataURL('image/jpeg', PHOTO_JPEG_QUALITY)
    if (dataUrlBytes(url) > MAX_BYTES) url = canvas.toDataURL('image/jpeg', 0.6)
    if (dataUrlBytes(url) > MAX_BYTES) throw new Error('That photo is still larger than 8 MB after shrinking it.')
    return url
  } finally {
    d.close()
  }
}
