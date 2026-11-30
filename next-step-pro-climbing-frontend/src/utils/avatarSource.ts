import { imageTypeOf, isHeic, toUploadableImage } from './imageUtils'

/** The avatar picker's `accept`: the extensions keep an iPhone photo from being greyed out. */
export const AVATAR_ACCEPT = 'image/*,.heic,.heif'

/**
 * What the avatar cropper is given for a picked file, or null when it is not an image at all.
 *
 * The type falls back to the extension: desktop Chrome reports an iPhone's `.heic` with no type,
 * and checking `file.type` alone refused the very photo the picker exists for. A HEIC is decoded
 * to JPEG up front, because a browser that cannot read HEIC (desktop Chrome, Firefox) would open
 * the cropper on an empty square with nothing to say why; the decode fails with a message that
 * says what to do instead (`imageUnreadableHeic`).
 */
export async function avatarSource(file: File): Promise<Blob | null> {
  if (!imageTypeOf(file).startsWith('image/')) return null
  return isHeic(file) ? toUploadableImage(file) : file
}
