import { useEffect, useRef } from 'react'
import { revokePendingPreviews } from '../utils/pendingBlockDraft'

type PendingBlocks = Parameters<typeof revokePendingPreviews>[0]

/**
 * Releases the blob: previews still queued in a CMS editor when it unmounts. The cleanup reads
 * the list through a ref: a cleanup registered once at mount closes over the first render's
 * list, which is always empty, so it revoked nothing and every picked image leaked its URL.
 */
export function useRevokePendingPreviewsOnUnmount(blocks: PendingBlocks): void {
  const latest = useRef(blocks)
  useEffect(() => {
    latest.current = blocks
  }, [blocks])
  useEffect(() => {
    const ref = latest
    return () => revokePendingPreviews(ref.current)
  }, [])
}
