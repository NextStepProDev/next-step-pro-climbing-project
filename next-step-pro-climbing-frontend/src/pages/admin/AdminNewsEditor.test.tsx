import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { ToastProvider } from '../../context/ToastContext'
import { AdminNewsPanel } from './AdminNewsPanel'

/**
 * Characterization tests: they pin what the news panel does today, so that moving it into
 * smaller files cannot quietly change it. Written against the panel before it was split.
 */

vi.mock('react-i18next', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-i18next')>()),
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) => (opts ? `${key}:${Object.values(opts).join(',')}` : key),
    i18n: { language: 'pl' },
  }),
}))

const article = (id: string, language: string) => ({
  id, title: 'Artykuł', excerpt: '', language, translationGroupId: 'g1',
  published: false, publishedAt: null, thumbnailUrl: null, createdAt: '2026-10-01T10:00:00Z',
})
const articles = [article('n1', 'pl'), article('n2', 'en')]

const detail = {
  ...articles[0], updatedAt: '2026-10-01T10:00:00Z',
  thumbnailFocalPointX: null, thumbnailFocalPointY: null,
  blocks: [
    { id: 'b1', blockType: 'TEXT', content: 'Stary akapit', imageUrl: null, caption: null, albumId: null, displayOrder: 0 },
  ],
}

const api = {
  updateMeta: vi.fn(), updateTextBlock: vi.fn(), addTextBlock: vi.fn(), addVideoEmbedBlock: vi.fn(),
  deleteBlock: vi.fn(), publish: vi.fn(), delete: vi.fn(), duplicateAsTranslation: vi.fn(),
  syncMediaToTranslations: vi.fn(),
}

vi.mock('../../api/client', () => ({
  adminNewsApi: {
    getAll: () => Promise.resolve({ content: articles }),
    getById: (id: string) => Promise.resolve({ ...detail, id }),
    updateMeta: (...a: unknown[]) => api.updateMeta(...a),
    updateTextBlock: (...a: unknown[]) => api.updateTextBlock(...a),
    addTextBlock: (...a: unknown[]) => api.addTextBlock(...a),
    addVideoEmbedBlock: (...a: unknown[]) => api.addVideoEmbedBlock(...a),
    deleteBlock: (...a: unknown[]) => api.deleteBlock(...a),
    publish: (...a: unknown[]) => api.publish(...a),
    delete: (...a: unknown[]) => api.delete(...a),
    duplicateAsTranslation: (...a: unknown[]) => api.duplicateAsTranslation(...a),
    syncMediaToTranslations: (...a: unknown[]) => api.syncMediaToTranslations(...a),
  },
  adminAssetsApi: { list: () => Promise.resolve([]) },
  galleryApi: { getAlbums: () => Promise.resolve([]), getAlbum: () => Promise.resolve({ photos: [] }) },
}))

beforeEach(() => {
  localStorage.clear()
  for (const fn of Object.values(api)) fn.mockReset().mockResolvedValue({})
})

const renderPanel = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter><ToastProvider><AdminNewsPanel /></ToastProvider></MemoryRouter>
    </QueryClientProvider>,
  )

async function openEditor(user: ReturnType<typeof userEvent.setup>) {
  renderPanel()
  await user.click(await screen.findByTitle('news.edit (PL)'))
  await screen.findByDisplayValue('Artykuł')
}

describe('AdminNewsPanel — the editor', () => {
  it('saves the title, an edited block and a new paragraph, and skips an empty paragraph', async () => {
    const user = userEvent.setup()
    await openEditor(user)

    const title = screen.getByDisplayValue('Artykuł')
    await user.clear(title)
    await user.type(title, 'Wyjazd w Tatry')
    const oldBlock = screen.getByDisplayValue('Stary akapit')
    await user.clear(oldBlock)
    await user.type(oldBlock, 'Nowy akapit')
    await user.click(screen.getByText('news.addParagraph'))
    await user.click(screen.getByText('news.addParagraph'))
    const boxes = screen.getAllByRole('textbox')
    await user.type(boxes[boxes.length - 2], 'Dodany')

    await user.click(screen.getByText('news.saveDraft'))

    await waitFor(() => expect(api.addTextBlock).toHaveBeenCalledTimes(1))
    expect(api.updateMeta).toHaveBeenCalledWith('n1', { title: 'Wyjazd w Tatry', excerpt: '' })
    expect(api.updateTextBlock).toHaveBeenCalledWith('b1', { content: 'Nowy akapit' })
    expect(api.addTextBlock).toHaveBeenCalledWith('n1', { content: 'Dodany' })
  })

  it('asks whether to copy a new video to the other language versions before saving it', async () => {
    const user = userEvent.setup()
    await openEditor(user)

    await user.click(screen.getByText('news.addVideo'))
    const boxes = screen.getAllByRole('textbox')
    await user.type(boxes[boxes.length - 1], 'https://youtu.be/abcdefghijk')
    await user.click(screen.getByText('news.saveDraft'))

    expect(await screen.findByText('news.syncMediaModalMessage')).toBeInTheDocument()
    expect(api.addVideoEmbedBlock).not.toHaveBeenCalled()

    await user.click(screen.getByText('news.syncMediaConfirm'))

    await waitFor(() => expect(api.syncMediaToTranslations).toHaveBeenCalledWith('n1'))
    expect(api.addVideoEmbedBlock).toHaveBeenCalledWith('n1', 'https://youtu.be/abcdefghijk')
  })

  it('saves pending changes first when publishing from the editor', async () => {
    const user = userEvent.setup()
    await openEditor(user)
    await user.type(screen.getByDisplayValue('Artykuł'), ' I')

    await user.click(screen.getByText('news.publish'))

    await waitFor(() => expect(api.publish).toHaveBeenCalledWith('n1'))
    expect(api.updateMeta.mock.invocationCallOrder[0]).toBeLessThan(api.publish.mock.invocationCallOrder[0])
  })

  it('asks before deleting a saved block', async () => {
    const user = userEvent.setup()
    await openEditor(user)

    await user.click(screen.getByTitle('news.deleteBlock'))
    expect(api.deleteBlock).not.toHaveBeenCalled()
    expect(screen.getByText('news.deleteBlockConfirmMessage')).toBeInTheDocument()

    await user.click(screen.getAllByRole('button', { name: 'news.delete' }).at(-1)!)

    await waitFor(() => expect(api.deleteBlock).toHaveBeenCalledWith('b1'))
  })

  it('asks before deleting this language version, then deletes only it', async () => {
    const user = userEvent.setup()
    await openEditor(user)

    await user.click(screen.getByText('news.deleteSingleVersion:PL'))
    expect(screen.getByText('news.deleteSingleConfirmMessage:PL')).toBeInTheDocument()

    await user.click(screen.getAllByRole('button', { name: 'news.delete' }).at(-1)!)

    await waitFor(() => expect(api.delete).toHaveBeenCalledWith('n1'))
    expect(api.delete).toHaveBeenCalledTimes(1)
  })

  it('duplicates into a missing language from the editor', async () => {
    const user = userEvent.setup()
    await openEditor(user)

    await user.click(screen.getByRole('button', { name: 'ES' }))

    await waitFor(() => expect(api.duplicateAsTranslation).toHaveBeenCalledWith('n1', 'es'))
  })
})
