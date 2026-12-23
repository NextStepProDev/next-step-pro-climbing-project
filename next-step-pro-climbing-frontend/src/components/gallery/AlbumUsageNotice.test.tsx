import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { AlbumUsageNotice } from './AdminArticleGallery'

vi.mock('react-i18next', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-i18next')>()),
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) => (opts ? `${key}:${Object.values(opts).join(',')}` : key),
    i18n: { language: 'pl' },
  }),
}))

describe('AlbumUsageNotice', () => {
  it('should name every article that will lose the album, drafts marked', () => {
    render(<AlbumUsageNotice articles={[
      { newsId: 'n1', title: 'Camp report', language: 'en', published: true },
      { newsId: 'n2', title: 'Relacja z obozu', language: 'pl', published: false },
    ]} />)

    expect(screen.getByText('galleryAdmin.albumUsage.usedIn:2')).toBeInTheDocument()
    expect(screen.getByText(/Camp report/)).toBeInTheDocument()
    const draft = screen.getByText(/Relacja z obozu/).closest('li')!
    expect(draft.textContent).toContain('news.albumPicker.draft')
  })

  it('should say nothing when no article embeds the album', () => {
    const { container } = render(<AlbumUsageNotice articles={[]} />)

    expect(container).toBeEmptyDOMElement()
  })

  it('should not pass a failed check off as "used nowhere"', () => {
    render(<AlbumUsageNotice articles={undefined} />)

    expect(screen.getByText('galleryAdmin.albumUsage.checkFailed')).toBeInTheDocument()
  })
})
