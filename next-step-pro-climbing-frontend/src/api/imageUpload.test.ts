import { afterEach, describe, expect, it, vi } from 'vitest'
import { adminAssetsApi, adminGalleryApi, adminSiteApi } from './client'

vi.mock('../utils/imageUtils', async (original) => ({
  ...(await original<typeof import('../utils/imageUtils')>()),
  compressImage: async () => new File(['small'], 'small.jpg', { type: 'image/jpeg' }),
}))

const photo = () => new File(['x'], 'photo.jpg', { type: 'image/jpeg' })

function captureForm() {
  const fetchMock = vi.fn<typeof fetch>(async () => new Response('{}', { status: 200 }))
  vi.stubGlobal('fetch', fetchMock)
  return () => fetchMock.mock.calls[0][1]?.body as FormData
}

describe('picture uploads from the panel', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('sends the compressed file, not the original', async () => {
    const form = captureForm()
    await adminAssetsApi.upload(photo())
    expect((form().get('file') as File).name).toBe('small.jpg')
  })

  it('leaves an empty caption out', async () => {
    const form = captureForm()
    await adminGalleryApi.uploadPhoto('album', photo(), '')
    expect(form().has('caption')).toBe(false)
  })

  it('sends a focal point of zero, which is the left or top edge', async () => {
    const form = captureForm()
    await adminSiteApi.uploadHeroImage(photo(), 0, 0.5)
    expect(form().get('focalPointX')).toBe('0')
    expect(form().get('focalPointY')).toBe('0.5')
  })

  it('refuses a file that is not a picture before sending anything', async () => {
    const form = captureForm()
    await expect(adminAssetsApi.upload(new File(['x'], 'a.txt', { type: 'text/plain' }))).rejects.toThrow()
    expect(form).toThrow()
  })
})
