// Turns an untrusted upload into two safe WebP files. The original bytes are
// never stored: decoding and re-encoding drops EXIF/XMP/IPTC (GPS included),
// and anything that is not really a JPEG, PNG or WebP is rejected.
import sharp from 'sharp'
import { AppError } from '../http/errors.mjs'

sharp.cache(false)
sharp.concurrency(1)

/** Format from the first bytes, independent of file name and declared type. */
export function sniffFormat(buffer) {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'jpeg'
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png'
  if (buffer.length >= 12 && buffer.toString('latin1', 0, 4) === 'RIFF' && buffer.toString('latin1', 8, 12) === 'WEBP') return 'webp'
  return null
}

export function createImageProcessor(limits) {
  const unsupported = () => new AppError(415, 'unsupported_image', '只接受 JPEG、PNG 或 WebP 圖片。')
  /** Format, size and pixel checks shared by photos and avatars. Returns the sniffed format. */
  async function inspect(buffer, maxBytes) {
    if (buffer.length > maxBytes) throw new AppError(413, 'file_too_large', `圖片超過 ${Math.round(maxBytes / 1048576)} MB。`)
    const sniffed = sniffFormat(buffer)
    if (!sniffed || !limits.acceptedFormats.includes(sniffed)) throw unsupported()
    let meta
    try { meta = await sharp(buffer, { limitInputPixels: false, pages: 1 }).metadata() } catch { throw new AppError(422, 'unreadable_image', '這張圖片無法讀取，可能已損壞。') }
    if (meta.format !== sniffed) throw unsupported()
    if (!meta.width || !meta.height) throw new AppError(422, 'unreadable_image', '這張圖片沒有可用的尺寸。')
    if (meta.width * meta.height > limits.maxInputPixels) {
      throw new AppError(413, 'too_many_pixels', `圖片解析度超過 ${Math.round(limits.maxInputPixels / 1e6)} 百萬像素。`)
    }
    return sniffed
  }
  return {
    /** Square 256×256 WebP for the account avatar, centre-cropped, EXIF orientation applied, metadata dropped. */
    async processAvatar(buffer, { maxBytes, size }) {
      await inspect(buffer, maxBytes)
      try {
        return await sharp(buffer, { limitInputPixels: limits.maxInputPixels, failOn: 'error', pages: 1 }).rotate()
          .resize({ width: size, height: size, fit: 'cover', position: 'centre' }).webp({ quality: 86, effort: 4 }).toBuffer()
      } catch { throw new AppError(422, 'unreadable_image', '這張圖片無法處理，可能已損壞。') }
    },
    async process(buffer) {
      if (buffer.length > limits.maxUploadBytes) throw new AppError(413, 'file_too_large', `圖片超過 ${Math.round(limits.maxUploadBytes / 1048576)} MB。`)
      const sniffed = sniffFormat(buffer)
      if (!sniffed || !limits.acceptedFormats.includes(sniffed)) throw unsupported()
      const input = () => sharp(buffer, { limitInputPixels: limits.maxInputPixels, failOn: 'error', pages: 1, sequentialRead: true })
      let meta
      // metadata() only parses the header, so the pixel limit is checked by hand below for a precise message.
      try { meta = await sharp(buffer, { limitInputPixels: false, pages: 1 }).metadata() } catch { throw new AppError(422, 'unreadable_image', '這張圖片無法讀取，可能已損壞。') }
      if (meta.format !== sniffed) throw unsupported()
      if (!meta.width || !meta.height) throw new AppError(422, 'unreadable_image', '這張圖片沒有可用的尺寸。')
      if (meta.width * meta.height > limits.maxInputPixels) {
        throw new AppError(413, 'too_many_pixels', `圖片解析度超過 ${Math.round(limits.maxInputPixels / 1e6)} 百萬像素。`)
      }
      try {
        // rotate() with no angle applies the EXIF orientation, then the tag is gone with the rest of the metadata.
        const full = await input().rotate().resize({ width: limits.fullMaxEdge, height: limits.fullMaxEdge, fit: 'inside', withoutEnlargement: true })
          .webp({ quality: limits.fullQuality, effort: 4 }).toBuffer({ resolveWithObject: true })
        const thumb = await sharp(full.data).resize({ width: limits.thumbMaxEdge, height: limits.thumbMaxEdge, fit: 'inside', withoutEnlargement: true })
          .webp({ quality: limits.thumbQuality, effort: 4 }).toBuffer()
        return { full: full.data, thumb, width: full.info.width, height: full.info.height }
      } catch (error) {
        if (/pixel limit/i.test(String(error?.message))) throw new AppError(413, 'too_many_pixels', `圖片解析度超過 ${Math.round(limits.maxInputPixels / 1e6)} 百萬像素。`)
        throw new AppError(422, 'unreadable_image', '這張圖片無法處理，可能已損壞。')
      }
    },
  }
}
