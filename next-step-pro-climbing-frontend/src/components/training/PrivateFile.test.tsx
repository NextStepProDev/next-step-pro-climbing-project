import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { PrivateDownloadButton } from './PrivateFile'

vi.mock('react-i18next', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-i18next')>()),
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'pl' } }),
}))

const fetchPrivateFile = vi.fn()
vi.mock('../../api/client', () => ({ fetchPrivateFile: (url: string) => fetchPrivateFile(url) }))

describe('PrivateDownloadButton', () => {
  const saved = vi.fn()

  beforeEach(() => {
    saved.mockClear()
    fetchPrivateFile.mockReset().mockResolvedValue(new Blob(['x']))
    URL.createObjectURL = vi.fn(() => 'blob:x')
    URL.revokeObjectURL = vi.fn()
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(saved)
  })
  afterEach(() => vi.restoreAllMocks())

  it('should save the file on every press, fetching it once', async () => {
    const user = userEvent.setup()
    render(
      <QueryClientProvider client={new QueryClient()}>
        <PrivateDownloadButton url="/files/1" fileName="plan.pdf" />
      </QueryClientProvider>,
    )
    expect(fetchPrivateFile).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button'))
    await waitFor(() => expect(saved).toHaveBeenCalledTimes(1))
    await user.click(screen.getByRole('button'))

    expect(saved).toHaveBeenCalledTimes(2)
    expect(fetchPrivateFile).toHaveBeenCalledTimes(1)
  })
})
