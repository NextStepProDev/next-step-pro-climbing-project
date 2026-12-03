import type { ContentBlockAdmin } from '../../../types'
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

export type PendingVideoBlock = {
  type: 'VIDEO_EMBED'
  tempId: string
  url: string
}

// Points at an existing album; the photos stay in the gallery and are read live.
export type PendingGalleryBlock = {
  type: 'GALLERY'
  tempId: string
  albumId: string
  caption: string
}

export type PendingBlock = PendingTextBlock | PendingImageBlock | PendingVideoBlock | PendingGalleryBlock

export type BlockEdit = { content?: string; caption?: string; albumId?: string }

/** Where the album picker's choice goes: a new block, or the block whose album is being changed. */
export type AlbumPickerTarget = { kind: 'new' } | { kind: 'existing'; blockId: string } | { kind: 'pending'; tempId: string }

export function initialEdit(b: ContentBlockAdmin): BlockEdit {
  return { content: b.content ?? undefined, caption: b.caption ?? undefined, albumId: b.albumId ?? undefined }
}

export function blockEditChanged(b: ContentBlockAdmin, edit: BlockEdit | undefined): boolean {
  if (!edit) return false
  if (b.blockType === 'TEXT' || b.blockType === 'VIDEO_EMBED') return edit.content !== (b.content ?? undefined)
  if (b.blockType === 'IMAGE') return edit.caption !== (b.caption ?? undefined)
  if (b.blockType === 'GALLERY') {
    return edit.caption !== (b.caption ?? undefined) || edit.albumId !== (b.albumId ?? undefined)
  }
  return false
}

export interface ArticleDraft {
  title: string
  excerpt: string
  blockEdits: Record<string, BlockEdit>
  pendingBlocks: PendingBlock[]
  thumbnailFromLibrary: string | null
  focalPoint: { x: number; y: number } | null
  /** Device images (new blocks + a new thumbnail) the draft could not keep. */
  droppedFiles: number
}

export function toArticleDraft(s: {
  title: string
  excerpt: string
  blockEdits: Record<string, BlockEdit>
  pendingBlocks: PendingBlock[]
  thumbnailFile: File | null
  thumbnailFromLibrary: string | null
  focalPoint: { x: number; y: number } | null
}): ArticleDraft {
  const { kept, dropped } = keepablePendingBlocks(s.pendingBlocks)
  return {
    title: s.title,
    excerpt: s.excerpt,
    blockEdits: s.blockEdits,
    pendingBlocks: kept,
    thumbnailFromLibrary: s.thumbnailFromLibrary,
    focalPoint: s.focalPoint,
    droppedFiles: dropped + (s.thumbnailFile ? 1 : 0),
  }
}
