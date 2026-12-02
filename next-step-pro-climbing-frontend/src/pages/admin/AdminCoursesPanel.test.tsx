import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { ToastProvider } from '../../context/ToastContext'
import { AdminCoursesPanel } from './AdminCoursesPanel'

/**
 * Characterization tests: they pin what the courses panel does today, so that moving it into
 * smaller files cannot quietly change it. Written against the panel before it was split.
 */

vi.mock('react-i18next', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-i18next')>()),
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) => (opts ? `${key}:${Object.values(opts).join(',')}` : key),
    i18n: { language: 'pl' },
  }),
}))

const course = (id: string, language: string, group: string, displayOrder: number, title: string) => ({
  id, title, language, translationGroupId: group, displayOrder, price: null,
  published: false, publishedAt: null, thumbnailUrl: null, createdAt: '2026-10-01T10:00:00Z',
})

const courses = [
  course('c1', 'pl', 'g1', 1, 'Kurs'),
  course('c2', 'en', 'g1', 1, 'Course'),
  course('c3', 'pl', 'g2', 2, 'Drugi kurs'),
]

const detail = {
  ...courses[0], updatedAt: '2026-10-01T10:00:00Z',
  thumbnailFocalPointX: null, thumbnailFocalPointY: null,
  blocks: [
    { id: 'b1', blockType: 'TEXT', content: 'Stary akapit', imageUrl: null, caption: null, displayOrder: 0 },
  ],
}

const api = {
  updateMeta: vi.fn(), updateTextBlock: vi.fn(), addTextBlock: vi.fn(), deleteBlock: vi.fn(),
  publish: vi.fn(), unpublish: vi.fn(), reorder: vi.fn(), delete: vi.fn(), duplicateAsTranslation: vi.fn(),
}

vi.mock('../../api/client', () => ({
  adminCoursesApi: {
    getAll: () => Promise.resolve(courses),
    getById: (id: string) => Promise.resolve({ ...detail, id }),
    updateMeta: (...a: unknown[]) => api.updateMeta(...a),
    updateTextBlock: (...a: unknown[]) => api.updateTextBlock(...a),
    addTextBlock: (...a: unknown[]) => api.addTextBlock(...a),
    deleteBlock: (...a: unknown[]) => api.deleteBlock(...a),
    publish: (...a: unknown[]) => api.publish(...a),
    unpublish: (...a: unknown[]) => api.unpublish(...a),
    reorder: (...a: unknown[]) => api.reorder(...a),
    delete: (...a: unknown[]) => api.delete(...a),
    duplicateAsTranslation: (...a: unknown[]) => api.duplicateAsTranslation(...a),
  },
  adminAssetsApi: { list: () => Promise.resolve([]) },
  galleryApi: { getAlbums: () => Promise.resolve([]), getAlbum: () => Promise.resolve({ photos: [] }) },
}))

beforeEach(() => {
  localStorage.clear()
  for (const fn of Object.values(api)) fn.mockReset().mockResolvedValue({})
  api.duplicateAsTranslation.mockResolvedValue({ ...detail, id: 'c4', language: 'es' })
})

const renderPanel = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter><ToastProvider><AdminCoursesPanel /></ToastProvider></MemoryRouter>
    </QueryClientProvider>,
  )

async function openEditor(user: ReturnType<typeof userEvent.setup>) {
  renderPanel()
  await user.click((await screen.findAllByTitle('courses.edit (PL)'))[0])
  await screen.findByDisplayValue('Kurs')
}

describe('AdminCoursesPanel — the list', () => {
  it('shows each language version of a group and offers the missing one as a translation', async () => {
    const user = userEvent.setup()
    renderPanel()

    expect(await screen.findByTitle('courses.edit (EN)')).toBeInTheDocument()
    expect(screen.getAllByTitle('courses.edit (PL)')).toHaveLength(2)

    await user.click(screen.getAllByTitle('courses.createTranslation:ES')[0])

    await waitFor(() => expect(api.duplicateAsTranslation).toHaveBeenCalledWith('c1', 'es'))
  })

  it('moves a group by sending the Polish versions in their new order', async () => {
    const user = userEvent.setup()
    renderPanel()

    await user.click((await screen.findAllByTitle('courses.moveDown'))[0])

    await waitFor(() => expect(api.reorder).toHaveBeenCalledWith(['c3', 'c1']))
  })

  it('publishes a group from its row', async () => {
    const user = userEvent.setup()
    renderPanel()

    await user.click((await screen.findAllByTitle('courses.publish editorUi.allLanguages'))[0])

    await waitFor(() => expect(api.publish).toHaveBeenCalledWith('c1'))
  })

  it('asks before deleting a group, then deletes every language version in it', async () => {
    const user = userEvent.setup()
    renderPanel()

    await user.click((await screen.findAllByTitle('courses.delete'))[0])
    expect(api.delete).not.toHaveBeenCalled()
    expect(screen.getByText('courses.deleteGroupConfirmMessage')).toBeInTheDocument()

    await user.click(screen.getAllByRole('button', { name: 'courses.delete' }).at(-1)!)

    await waitFor(() => expect(api.delete).toHaveBeenCalledTimes(2))
    expect(api.delete.mock.calls.map(([id]) => id)).toEqual(['c1', 'c2'])
  })
})

describe('AdminCoursesPanel — the editor', () => {
  it('saves the title, the price, an edited block and a new paragraph, and skips an empty paragraph', async () => {
    const user = userEvent.setup()
    await openEditor(user)

    const title = screen.getByDisplayValue('Kurs')
    await user.clear(title)
    await user.type(title, 'Kurs skalny')
    await user.type(screen.getByPlaceholderText('courses.pricePlaceholder'), '500 zł')
    const oldBlock = screen.getByDisplayValue('Stary akapit')
    await user.clear(oldBlock)
    await user.type(oldBlock, 'Nowy akapit')
    await user.click(screen.getByText('courses.addParagraph'))
    await user.click(screen.getByText('courses.addParagraph'))
    const boxes = screen.getAllByRole('textbox')
    await user.type(boxes[boxes.length - 2], 'Dodany')

    await user.click(screen.getByText('courses.saveDraft'))

    await waitFor(() => expect(api.addTextBlock).toHaveBeenCalledTimes(1))
    expect(api.updateMeta).toHaveBeenCalledWith('c1', { title: 'Kurs skalny', price: '500 zł' })
    expect(api.updateTextBlock).toHaveBeenCalledWith('b1', { content: 'Nowy akapit' })
    expect(api.addTextBlock).toHaveBeenCalledWith('c1', { content: 'Dodany' })
  })

  it('saves pending changes first when publishing from the editor', async () => {
    const user = userEvent.setup()
    await openEditor(user)
    await user.type(screen.getByDisplayValue('Kurs'), ' I')

    await user.click(screen.getByText('courses.publish'))

    await waitFor(() => expect(api.publish).toHaveBeenCalledWith('c1'))
    expect(api.updateMeta.mock.invocationCallOrder[0]).toBeLessThan(api.publish.mock.invocationCallOrder[0])
  })

  it('asks before leaving with unsaved changes', async () => {
    const user = userEvent.setup()
    await openEditor(user)
    await user.type(screen.getByDisplayValue('Kurs'), ' I')

    await user.click(screen.getByText('courses.backToList'))

    expect(await screen.findByText('courses.exitConfirmMessage')).toBeInTheDocument()
    expect(screen.getByDisplayValue('Kurs I')).toBeInTheDocument()
  })

  it('asks before deleting a saved block', async () => {
    const user = userEvent.setup()
    await openEditor(user)

    await user.click(screen.getByTitle('courses.deleteBlock'))
    expect(api.deleteBlock).not.toHaveBeenCalled()
    expect(screen.getByText('courses.deleteBlockConfirmMessage')).toBeInTheDocument()

    await user.click(screen.getAllByRole('button', { name: 'courses.delete' }).at(-1)!)

    await waitFor(() => expect(api.deleteBlock).toHaveBeenCalledWith('b1'))
  })

  it('asks before deleting this language version, then deletes only it', async () => {
    const user = userEvent.setup()
    await openEditor(user)

    await user.click(screen.getByText('courses.deleteSingleVersion:PL'))
    expect(screen.getByText('courses.deleteSingleConfirmMessage:PL')).toBeInTheDocument()

    await user.click(screen.getAllByRole('button', { name: 'courses.delete' }).at(-1)!)

    await waitFor(() => expect(api.delete).toHaveBeenCalledWith('c1'))
    expect(api.delete).toHaveBeenCalledTimes(1)
  })
})
