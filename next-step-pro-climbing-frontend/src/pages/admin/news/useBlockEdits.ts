import { useState } from 'react'
import type { ContentBlockAdmin } from '../../../types'
import { type BlockEdit, blockEditChanged, initialEdit } from './articleDraft'

function editsOf(blocks: ContentBlockAdmin[]): Record<string, BlockEdit> {
  const map: Record<string, BlockEdit> = {}
  blocks.forEach((b) => {
    map[b.id] = initialEdit(b)
  })
  return map
}

/**
 * Local edits of the saved blocks, keyed by block id, until the editor saves them. "Dirty" and
 * "what Save sends" both come from `changedBlocks`, so they cannot disagree about a block.
 */
export function useBlockEdits(blocks: ContentBlockAdmin[]) {
  const [blockEdits, setBlockEdits] = useState<Record<string, BlockEdit>>(() => editsOf(blocks))

  // Sync new blocks added via invalidate (e.g. after immediate ops) without resetting user edits.
  // Done as a guarded state update during render rather than in an effect, so it can't trigger
  // cascading re-renders; the guard makes it run only when a genuinely new block id appears.
  if (blocks.some((b) => !(b.id in blockEdits))) {
    setBlockEdits((prev) => {
      const next = { ...prev }
      blocks.forEach((b) => {
        if (!(b.id in next)) {
          next[b.id] = initialEdit(b)
        }
      })
      return next
    })
  }

  const changedBlocks = blocks.filter((b) => blockEditChanged(b, blockEdits[b.id]))

  return {
    blockEdits,
    setBlockEdits,
    changedBlocks,
    dirty: changedBlocks.length > 0,
    reset: () => setBlockEdits(editsOf(blocks)),
  }
}
