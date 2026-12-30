import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { AlbumArticle } from '../../types'
import { AdminGalleryPanel } from './AdminGalleryPanel'

vi.mock('react-i18next', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-i18next')>()),
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'pl' } }),
}))

const first = new File(['a'], 'a.jpg', { type: 'image/jpeg' })
const second = new File(['b'], 'b.jpg', { type: 'image/jpeg' })

vi.mock('../../components/ui/FileUpload', () => ({
  FileUpload: ({ onFileSelect }: { onFileSelect: (files: File[]) => void }) => (
    <button type="button" onClick={() => onFileSelect([first, second])}>pick</button>
  ),
}))

const album = { id: 'al1', name: 'Jura', description: null, displayOrder: 0, photoCount: 0, published: true, thumbnailUrl: null }
const uploadPhoto = vi.fn()
const deleteAlbum = vi.fn()
let albumArticles: () => Promise<AlbumArticle[]> = () => Promise.resolve([])

vi.mock('../../api/client', () => ({
  adminGalleryApi: {
    getAllAlbums: () => Promise.resolve([album]),
    getAlbum: () => Promise.resolve({ ...album, photos: [], thumbnailPhotoId: null }),
    // A plain function, not a vi.fn: a spy whose promise rejects fails the test by itself.
    getAlbumArticles: () => albumArticles(),
    deleteAlbum: (id: string) => deleteAlbum(id),
    uploadPhoto: (_albumId: string, file: File) => uploadPhoto(file),
  },
}))

beforeEach(() => {
  uploadPhoto.mockReset()
  deleteAlbum.mockReset().mockResolvedValue(undefined)
  let blobs = 0
  URL.createObjectURL = vi.fn(() => `blob:${++blobs}`)
  URL.revokeObjectURL = vi.fn()
})

describe('AdminGalleryPanel — a multi-photo upload that fails part-way', () => {
  it('keeps the dialog open with the photos that did not make it, and says why', async () => {
    uploadPhoto.mockResolvedValueOnce({}).mockRejectedValueOnce(new Error('za duże')).mockResolvedValue({})
    const user = userEvent.setup()
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <AdminGalleryPanel />
      </QueryClientProvider>,
    )

    await user.click(await screen.findByText('galleryAdmin.expand'))
    await user.click(await screen.findByText('galleryAdmin.addPhoto'))
    await user.click(screen.getByText('pick'))
    await user.click(screen.getByRole('button', { name: /galleryAdmin\.upload/ }))

    expect(await screen.findByText('za duże')).toBeTruthy()
    // The photo still waiting keeps its thumbnail; only the uploaded one is let go.
    expect(vi.mocked(URL.revokeObjectURL).mock.calls).toEqual([['blob:1']])
    await user.click(screen.getByRole('button', { name: /galleryAdmin\.upload/ }))
    await waitFor(() => expect(uploadPhoto).toHaveBeenCalledTimes(3))
    expect(uploadPhoto.mock.calls.map(([f]) => f)).toEqual([first, second, second])
  })
})

describe('AdminGalleryPanel — deleting an album', () => {
  const article: AlbumArticle = { newsId: 'n1', title: 'Camp report', language: 'en', published: true }

  /** Everything the dialog showed from the moment it appeared, one entry per distinct look. */
  function recordDialogLooks() {
    const looks: string[] = []
    const observer = new MutationObserver(() => {
      const look = document.querySelector('[role="dialog"]')?.textContent
      if (look && looks.at(-1) !== look) looks.push(look)
    })
    observer.observe(document.body, { childList: true, subtree: true, characterData: true })
    return { looks, stop: () => observer.disconnect() }
  }

  async function clickDelete() {
    const user = userEvent.setup()
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <AdminGalleryPanel />
      </QueryClientProvider>,
    )
    await user.click(await screen.findByTitle('galleryAdmin.deleteAlbumTitle'))
    return user
  }

  it.each([
    ['used nowhere', () => Promise.resolve([]), 'galleryAdmin.deleteAlbumMessage'],
    ['used in an article', () => Promise.resolve([article]), /Camp report/],
    ['impossible to check', () => Promise.reject(new Error('offline')), 'galleryAdmin.albumUsage.checkFailed'],
  ] as const)('shows the question once, in its final form, for an album %s', async (_case, answer, expected) => {
    let settle = () => {}
    const gate = new Promise<void>((resolve) => { settle = resolve })
    albumArticles = () => gate.then(answer)
    const { looks, stop } = recordDialogLooks()

    await clickDelete()
    settle()

    expect(await screen.findByText(expected)).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByText('galleryAdmin.albumUsage.checking')).toBeNull())
    stop()
    expect(looks).toHaveLength(1)
  })

  it('does not let the album go before the check has answered', async () => {
    let settle = () => {}
    albumArticles = () => new Promise((resolve) => { settle = () => resolve([]) })

    const user = await clickDelete()
    const early = screen.queryByRole('button', { name: 'galleryAdmin.deleteAlbumConfirm' })
    if (early) await user.click(early)
    expect(deleteAlbum).not.toHaveBeenCalled()

    settle()
    await user.click(await screen.findByRole('button', { name: 'galleryAdmin.deleteAlbumConfirm' }))
    expect(deleteAlbum).toHaveBeenCalledExactlyOnceWith('al1')
  })
})
