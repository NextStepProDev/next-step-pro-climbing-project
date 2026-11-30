import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { BadgeSection } from './AdminSitePanel'

vi.mock('react-i18next', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-i18next')>()),
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'pl' } }),
}))

const api = vi.hoisted(() => ({
  getBadge: vi.fn(),
  getBadgeLeft: vi.fn(),
  setBadgeUrl: vi.fn(),
  setBadgeLeftUrl: vi.fn(),
  deleteBadge: vi.fn(),
  deleteBadgeLeft: vi.fn(),
}))
vi.mock('../../api/client', () => ({ adminSiteApi: api }))
// Only opened by a click this test never makes; it would otherwise fetch the media library.
vi.mock('../../components/ui/MediaPickerModal', () => ({ MediaPickerModal: () => null }))

function renderSide(side: 'right' | 'left') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <BadgeSection side={side} />
    </QueryClientProvider>,
  )
}

/* The two badge sections were one component copied, now one component and a table of what
   differs. A swapped entry in that table compiles fine and quietly edits the other badge —
   this is what would catch it. */
describe('BadgeSection', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    api.getBadge.mockResolvedValue({ imageUrl: '/right.png', linkUrl: null })
    api.getBadgeLeft.mockResolvedValue({ imageUrl: '/left.png', linkUrl: null })
    api.deleteBadge.mockResolvedValue(undefined)
    api.deleteBadgeLeft.mockResolvedValue(undefined)
  })

  it.each([
    ['left', 'site.badgeLeftTitle', 'site.deleteBadgeLeft', '/left.png', api.deleteBadgeLeft, api.deleteBadge],
    ['right', 'site.badgeTitle', 'site.deleteBadge', '/right.png', api.deleteBadge, api.deleteBadgeLeft],
  ] as const)('the %s side shows and deletes its own badge', async (side, title, removeLabel, image, own, other) => {
    const user = userEvent.setup()
    renderSide(side)

    expect(await screen.findByText(title)).toBeTruthy()
    await waitFor(() => expect(screen.getByRole('img').getAttribute('src')).toBe(image))

    await user.click(screen.getByRole('button', { name: removeLabel }))
    // The confirmation's button carries the same label as the one that opened it.
    const [, confirm] = screen.getAllByRole('button', { name: removeLabel })
    await user.click(confirm)

    await waitFor(() => expect(own).toHaveBeenCalledTimes(1))
    expect(other).not.toHaveBeenCalled()
  })
})
