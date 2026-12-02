import { useState } from 'react'
import type { ContentBlockAdmin } from '../../../types'
import type { BlockEdit } from './courseDraft'

function editsOf(blocks: ContentBlockAdmin[]): Record<string, BlockEdit> {
  const map: Record<string, BlockEdit> = {}
  blocks.forEach((b) => {
    map[b.id] = { content: b.content ?? undefined, caption: b.caption ?? undefined }
  })
  return map
}

/**
 * Whether an edit differs from the saved block. One definition for "is the editor dirty" and
 * "what does Save send" — two copies of this predicate could disagree about the same block.
 */
function isChanged(block: ContentBlockAdmin, edit: BlockEdit | undefined): boolean {
  if (!edit) return false
  if (block.blockType === 'TEXT') return edit.content !== (block.content ?? undefined)
  if (block.blockType === 'IMAGE') return edit.caption !== (block.caption ?? undefined)
  return false
}

/** Local edits of the saved blocks, keyed by block id, until the editor saves them. */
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
          next[b.id] = { content: b.content ?? undefined, caption: b.caption ?? undefined }
        }
      })
      return next
    })
  }

  const changedBlocks = blocks.filter((b) => isChanged(b, blockEdits[b.id]))

  return {
    blockEdits,
    setBlockEdits,
    changedBlocks,
    dirty: changedBlocks.length > 0,
    reset: () => setBlockEdits(editsOf(blocks)),
  }
}
