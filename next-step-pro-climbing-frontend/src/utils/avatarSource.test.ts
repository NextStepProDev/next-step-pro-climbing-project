import { describe, it, expect, vi, beforeEach } from 'vitest'
import { avatarSource } from './avatarSource'

const converted = new File(['jpeg'], 'IMG_0412.jpg', { type: 'image/jpeg' })

vi.mock('./imageUtils', async () => {
  const actual = await vi.importActual<typeof import('./imageUtils')>('./imageUtils')
  return { ...actual, toUploadableImage: vi.fn(async () => converted) }
})

describe('avatarSource', () => {
  beforeEach(() => vi.clearAllMocks())

  it('hands a plain photo to the cropper as it is', async () => {
    const photo = new File(['x'], 'me.jpg', { type: 'image/jpeg' })
    expect(await avatarSource(photo)).toBe(photo)
  })

  /**
   * Found in the twin apps: desktop Chrome reports an iPhone's `.heic` with no type at all, so the
   * avatar picker refused the very photo it exists for as "not an image".
   */
  it('takes an iPhone photo whose browser reports no file type, decoded to JPEG', async () => {
    const heic = new File(['x'], 'IMG_0412.HEIC', { type: '' })
    expect(await avatarSource(heic)).toBe(converted)
  })

  /** Decoded up front: where the browser cannot read HEIC the cropper would open on an empty square. */
  it('decodes a HEIC before the cropper sees it', async () => {
    const { toUploadableImage } = await import('./imageUtils')
    const heic = new File(['x'], 'IMG_0412.heic', { type: 'image/heic' })
    expect(await avatarSource(heic)).toBe(converted)
    expect(toUploadableImage).toHaveBeenCalledWith(heic)
  })

  it('refuses a file that is not an image', async () => {
    expect(await avatarSource(new File(['x'], 'cv.pdf', { type: 'application/pdf' }))).toBeNull()
  })
})
