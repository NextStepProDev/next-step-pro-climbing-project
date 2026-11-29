import { describe, it, expect, vi, afterEach } from 'vitest'
import { renderHook } from '@testing-library/react'
import { useRevokePendingPreviewsOnUnmount } from './useRevokePendingPreviewsOnUnmount'

type Block = { type: string; source?: string; preview?: string }

describe('useRevokePendingPreviewsOnUnmount', () => {
  afterEach(() => vi.restoreAllMocks())

  it('should revoke the previews queued at unmount, not the ones queued at mount', () => {
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    const { rerender, unmount } = renderHook(
      ({ blocks }: { blocks: Block[] }) => useRevokePendingPreviewsOnUnmount(blocks),
      { initialProps: { blocks: [] as Block[] } },
    )

    rerender({
      blocks: [
        { type: 'IMAGE', source: 'file', preview: 'blob:device' },
        { type: 'IMAGE', source: 'library', preview: 'blob:library' },
        { type: 'TEXT' },
      ],
    })
    expect(revoke).not.toHaveBeenCalled()

    unmount()

    expect(revoke).toHaveBeenCalledTimes(1)
    expect(revoke).toHaveBeenCalledWith('blob:device')
  })
})
