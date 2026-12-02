import type { Dispatch, SetStateAction } from 'react'
import { useTranslation } from 'react-i18next'
import { ImageIcon, Images, Library, Type } from 'lucide-react'
import { Button } from '../../../components/ui/Button'
import type { ContentBlockAdmin } from '../../../types'
import { CMS_IMAGE_ACCEPT } from '../../../utils/imageUtils'
import { BlockEditor } from './BlockEditor'
import { PendingBlockItem } from './PendingBlockItem'
import type { BlockEdit, PendingBlock } from './courseDraft'

/**
 * Saved blocks (edited in place, moved and deleted at once) followed by the new ones waiting for
 * "Save". Holds no state: the editor reads all of it when saving.
 */
export function ContentBlocksSection({
  blocks,
  blockEdits,
  onBlockEdit,
  onMoveBlock,
  onDeleteBlock,
  pendingBlocks,
  setPendingBlocks,
  onPickLibrary,
  onPickGallery,
}: {
  blocks: ContentBlockAdmin[]
  blockEdits: Record<string, BlockEdit>
  onBlockEdit: (blockId: string, edit: BlockEdit) => void
  onMoveBlock: (blockId: string, direction: 'UP' | 'DOWN') => void
  onDeleteBlock: (blockId: string) => void
  pendingBlocks: PendingBlock[]
  setPendingBlocks: Dispatch<SetStateAction<PendingBlock[]>>
  onPickLibrary: () => void
  onPickGallery: () => void
}) {
  const { t } = useTranslation('admin')

  return (
    <section className="bg-surface-800 border border-surface-700 rounded-lg p-6">
      <h3 className="text-lg font-semibold text-surface-100 mb-4">{t('courses.sectionContent')}</h3>

      {/* Existing blocks */}
      {blocks.length > 0 || pendingBlocks.length > 0 ? (
        <div className="space-y-4 mb-6">
          {blocks.map((block, index) => (
            <BlockEditor
              key={block.id}
              block={block}
              editState={blockEdits[block.id] ?? { content: block.content ?? undefined, caption: block.caption ?? undefined }}
              onChange={(edit) => onBlockEdit(block.id, edit)}
              isFirst={index === 0}
              isLast={index === blocks.length - 1 && pendingBlocks.length === 0}
              onMoveUp={() => onMoveBlock(block.id, 'UP')}
              onMoveDown={() => onMoveBlock(block.id, 'DOWN')}
              onDelete={() => onDeleteBlock(block.id)}
            />
          ))}

          {/* Pending new blocks */}
          {pendingBlocks.map((pending) => (
            <PendingBlockItem
              key={pending.tempId}
              block={pending}
              onChange={(updated) =>
                setPendingBlocks((prev) =>
                  prev.map((b) => (b.tempId === pending.tempId ? { ...b, ...updated } as PendingBlock : b))
                )
              }
              onDelete={() => {
                if (pending.type === 'IMAGE' && pending.source === 'file' && pending.preview) URL.revokeObjectURL(pending.preview)
                setPendingBlocks((prev) => prev.filter((b) => b.tempId !== pending.tempId))
              }}
            />
          ))}
        </div>
      ) : (
        <p className="text-surface-400 text-sm mb-6">{t('courses.noBlocks')}</p>
      )}

      {/* Dodaj blok */}
      <div className="flex items-center gap-3 pt-2">
        <Button
          variant="secondary"
          onClick={() =>
            setPendingBlocks((prev) => [
              ...prev,
              { type: 'TEXT', tempId: crypto.randomUUID(), content: '' },
            ])
          }
        >
          <Type className="h-4 w-4 mr-1.5" />
          {t('courses.addParagraph')}
        </Button>

        <label className="cursor-pointer">
          <input
            type="file"
            accept={CMS_IMAGE_ACCEPT}
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0]
              if (!file) return
              const preview = URL.createObjectURL(file)
              setPendingBlocks((prev) => [
                ...prev,
                { type: 'IMAGE', tempId: crypto.randomUUID(), source: 'file', file, preview, caption: '' },
              ])
              e.target.value = ''
            }}
          />
          <span className="inline-flex items-center gap-2 px-3 py-2 bg-surface-800 border border-surface-600 rounded text-sm text-surface-200 hover:border-surface-400 transition-colors cursor-pointer font-medium">
            <ImageIcon className="h-4 w-4" />
            {t('courses.addImage')}
          </span>
        </label>

        <button
          onClick={onPickLibrary}
          className="inline-flex items-center gap-2 px-3 py-2 bg-surface-800 border border-surface-600 rounded text-sm text-surface-200 hover:border-surface-400 transition-colors font-medium"
        >
          <Library className="h-4 w-4" />
          {t('mediaPicker.chooseFromLibrary')}
        </button>

        <button
          onClick={onPickGallery}
          className="inline-flex items-center gap-2 px-3 py-2 bg-surface-800 border border-surface-600 rounded text-sm text-surface-200 hover:border-surface-400 transition-colors font-medium"
        >
          <Images className="h-4 w-4" />
          {t('galleryPicker.chooseFromGallery')}
        </button>
      </div>
    </section>
  )
}
