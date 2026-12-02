import { keepablePendingBlocks } from '../../../utils/pendingBlockDraft'

// ---------- Pending block types (not yet saved) ----------

export type PendingTextBlock = {
  type: 'TEXT'
  tempId: string
  content: string
}

export type PendingImageBlock = {
  type: 'IMAGE'
  tempId: string
  caption: string
  source: 'file' | 'library' | 'gallery'
  file?: File
  preview?: string
  imageUrl?: string
}

export type PendingBlock = PendingTextBlock | PendingImageBlock

export type BlockEdit = { content?: string; caption?: string }

export interface CourseDraft {
  title: string
  price: string
  blockEdits: Record<string, BlockEdit>
  pendingBlocks: PendingBlock[]
  thumbnailFromLibrary: string | null
  focalPoint: { x: number; y: number }
  /** Device images (new blocks + a new thumbnail) the draft could not keep. */
  droppedFiles: number
}

export function toCourseDraft(s: {
  title: string
  price: string
  blockEdits: Record<string, BlockEdit>
  pendingBlocks: PendingBlock[]
  thumbnailFile: File | null
  thumbnailFromLibrary: string | null
  focalPoint: { x: number; y: number }
}): CourseDraft {
  const { kept, dropped } = keepablePendingBlocks(s.pendingBlocks)
  return {
    title: s.title,
    price: s.price,
    blockEdits: s.blockEdits,
    pendingBlocks: kept,
    thumbnailFromLibrary: s.thumbnailFromLibrary,
    focalPoint: s.focalPoint,
    droppedFiles: dropped + (s.thumbnailFile ? 1 : 0),
  }
}
