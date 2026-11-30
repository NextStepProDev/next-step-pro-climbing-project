import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronUp, ChevronDown, X, Plus, Library, Images, HardDriveUpload } from 'lucide-react'
import { RichTextEditor } from './RichTextEditor'
import { MediaPickerModal } from './MediaPickerModal'
import { GalleryPickerModal } from './GalleryPickerModal'
import { adminAssetsApi } from '../../api/client'
import type { BioBlock } from './bioBlocks'
import { getErrorMessage } from '../../utils/errors'
import { CMS_IMAGE_ACCEPT } from '../../utils/imageUtils'

export type { BioBlock } from './bioBlocks'

// ─── Component ────────────────────────────────────────────────────────────────

// A replacement remembers the BLOCK, not its position: the upload from disk takes seconds, and a
// block removed or moved above it meanwhile sent the photo onto another block — or, past the end of
// the list, into a hole that crashed the editor.
type PickerAction = { action: 'add' } | { action: 'replace'; target: BioBlock }

export function BioBlockEditor({
  blocks,
  onChange,
}: {
  blocks: BioBlock[]
  onChange: (blocks: BioBlock[]) => void
}) {
  const { t } = useTranslation('admin')
  const [mediaPickerAction, setMediaPickerAction] = useState<PickerAction | null>(null)
  const [galleryPickerAction, setGalleryPickerAction] = useState<PickerAction | null>(null)
  const [isUploading, setIsUploading] = useState(false)
  const diskRef = useRef<HTMLInputElement>(null)
  const diskActionRef = useRef<PickerAction | null>(null)
  const [uploadError, setUploadError] = useState<string | null>(null)
  // The blocks as they are NOW, for the upload that finishes later. Built from the blocks captured
  // at the click, the new photo reverted everything typed into the bio while it was uploading.
  const latestBlocks = useRef(blocks)
  useEffect(() => {
    latestBlocks.current = blocks
  }, [blocks])

  // A key per row, kept beside the blocks and moved with them. Keyed by index, a moved block left
  // its RichTextEditor's own state (the preview switch) on the position it vacated, so after
  // "move down" the preview showed on the OTHER block. Not a field on the block: blocks are
  // serialised into the bio text, and a key has no business there. Minted only in handlers, never
  // in render. A block list replaced from outside keeps the keys by position — what index keys did —
  // and rows past the old length fall back to their index until the next edit gives them a key.
  // Read through a ref, like latestBlocks: a photo lands after an await, and the keys captured at
  // the click would put back the order from before any move made while it uploaded.
  const [rowKeys, setRowKeysState] = useState<string[]>(() => blocks.map(() => crypto.randomUUID()))
  const latestKeys = useRef(rowKeys)
  const setRowKeys = (keys: string[]) => {
    latestKeys.current = keys
    setRowKeysState(keys)
  }
  const alignedKeys = (length: number) =>
    Array.from({ length }, (_, i) => latestKeys.current[i] ?? crypto.randomUUID())
  const swapKeys = (a: number, b: number) => {
    const next = alignedKeys(blocks.length)
    ;[next[a], next[b]] = [next[b], next[a]]
    setRowKeys(next)
  }

  const moveUp = (idx: number) => {
    if (idx === 0) return
    const next = [...blocks]
    ;[next[idx - 1], next[idx]] = [next[idx], next[idx - 1]]
    swapKeys(idx - 1, idx)
    onChange(next)
  }

  const moveDown = (idx: number) => {
    if (idx === blocks.length - 1) return
    const next = [...blocks]
    ;[next[idx], next[idx + 1]] = [next[idx + 1], next[idx]]
    swapKeys(idx, idx + 1)
    onChange(next)
  }

  const remove = (idx: number) => {
    setRowKeys(alignedKeys(blocks.length).filter((_, i) => i !== idx))
    onChange(blocks.filter((_, i) => i !== idx))
  }

  const appendKey = (length: number) => setRowKeys([...alignedKeys(length), crypto.randomUUID()])

  const updateText = (idx: number, content: string) => {
    const next = [...blocks]
    next[idx] = { type: 'text', content }
    onChange(next)
  }

  const applyImageUrl = (url: string, action: PickerAction | null) => {
    if (!action) return
    const current = latestBlocks.current
    if (action.action === 'add') {
      appendKey(current.length)
      onChange([...current, { type: 'image', url, alt: '' }])
    } else {
      const at = current.indexOf(action.target)
      const image: BioBlock = { type: 'image', url, alt: '' }
      // Gone meanwhile: keep the photo rather than drop an upload that already happened
      if (at < 0) appendKey(current.length)
      onChange(at < 0 ? [...current, image] : current.map((b, i) => (i === at ? image : b)))
    }
  }

  const handleDiskChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    e.target.value = ''
    setIsUploading(true)
    setUploadError(null)
    try {
      const asset = await adminAssetsApi.upload(file)
      applyImageUrl(asset.url, diskActionRef.current)
    } catch (err) {
      // Said here: a refused file (too big, wrong type) used to end the spinner and nothing else
      setUploadError(getErrorMessage(err))
    } finally {
      setIsUploading(false)
    }
  }

  const openDisk = (action: PickerAction) => {
    diskActionRef.current = action
    diskRef.current?.click()
  }

  const btnCls = 'p-1.5 rounded-lg bg-surface-900/80 text-surface-300 hover:text-surface-100 transition-colors'
  const arrowCls = 'p-1 rounded text-surface-500 hover:text-surface-100 hover:bg-surface-700 disabled:opacity-25 disabled:cursor-not-allowed transition-colors'

  return (
    <div className="space-y-3">
      {blocks.length === 0 && (
        <p className="text-sm text-surface-500 italic">
          {t('editorUi.bio.empty')}
        </p>
      )}

      {blocks.map((block, idx) => (
        <div key={rowKeys[idx] ?? `row-${idx}`} className="flex gap-2 items-start">
          {/* Order arrows */}
          <div className="flex flex-col gap-0.5 shrink-0 pt-1">
            <button type="button" onClick={() => moveUp(idx)} disabled={idx === 0} className={arrowCls} title={t('editorUi.bio.moveUp')}>
              <ChevronUp className="w-4 h-4" />
            </button>
            <button type="button" onClick={() => moveDown(idx)} disabled={idx === blocks.length - 1} className={arrowCls} title={t('editorUi.bio.moveDown')}>
              <ChevronDown className="w-4 h-4" />
            </button>
          </div>

          {/* Content */}
          <div className="flex-1 min-w-0">
            {block.type === 'text' ? (
              <RichTextEditor
                value={block.content}
                onChange={(v) => updateText(idx, v)}
                rows={16}
              />
            ) : (
              <div className="relative rounded-lg overflow-hidden border border-surface-600 bg-surface-800">
                <img src={block.url} alt={block.alt} className="max-h-56 w-full object-contain" />
                {/* Replace buttons overlay */}
                <div className="absolute top-2 right-2 flex gap-1">
                  <button type="button" className={btnCls} title={t('editorUi.bio.replaceLibrary')}
                    onClick={() => setMediaPickerAction({ action: 'replace', target: block })}>
                    <Library className="w-3.5 h-3.5" />
                  </button>
                  <button type="button" className={btnCls} title={t('editorUi.bio.replaceGallery')}
                    onClick={() => setGalleryPickerAction({ action: 'replace', target: block })}>
                    <Images className="w-3.5 h-3.5" />
                  </button>
                  <button type="button" className={btnCls} title={t('editorUi.bio.replaceDisk')}
                    onClick={() => openDisk({ action: 'replace', target: block })}>
                    <HardDriveUpload className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Delete */}
          <button type="button" onClick={() => remove(idx)}
            className="p-1.5 mt-1 shrink-0 rounded text-surface-500 hover:text-rose-400 transition-colors"
            title={t('editorUi.bio.remove')}>
            <X className="w-4 h-4" />
          </button>
        </div>
      ))}

      {/* Add row */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 pt-1 border-t border-surface-700">
        <button type="button"
          onClick={() => {
            appendKey(blocks.length)
            onChange([...blocks, { type: 'text', content: '' }])
          }}
          className="flex items-center gap-1.5 text-sm text-primary-400 hover:text-primary-300 transition-colors">
          <Plus className="w-3.5 h-3.5" /> {t('editorUi.bio.addText')}
        </button>

        <span className="text-surface-600 text-xs">|</span>
        <span className="text-xs text-surface-400">{t('editorUi.bio.addPhoto')}</span>

        <button type="button"
          onClick={() => setMediaPickerAction({ action: 'add' })}
          className="flex items-center gap-1 text-sm text-surface-300 hover:text-surface-100 transition-colors"
          title={t('editorUi.bio.fromLibrary')}>
          <Library className="w-3.5 h-3.5" /> {t('editorUi.bio.library')}
        </button>
        <button type="button"
          onClick={() => setGalleryPickerAction({ action: 'add' })}
          className="flex items-center gap-1 text-sm text-surface-300 hover:text-surface-100 transition-colors"
          title={t('editorUi.bio.fromGallery')}>
          <Images className="w-3.5 h-3.5" /> {t('editorUi.bio.gallery')}
        </button>
        <button type="button"
          onClick={() => openDisk({ action: 'add' })}
          disabled={isUploading}
          className="flex items-center gap-1 text-sm text-surface-300 hover:text-surface-100 disabled:opacity-50 transition-colors"
          title={t('editorUi.bio.fromDisk')}>
          <HardDriveUpload className="w-3.5 h-3.5" />
          {isUploading ? t('editorUi.bio.uploading') : t('editorUi.bio.disk')}
        </button>
      </div>

      {uploadError && <p role="alert" className="text-sm text-rose-400">{uploadError}</p>}

      {/* Hidden disk input */}
      <input ref={diskRef} type="file" accept={CMS_IMAGE_ACCEPT} className="hidden" onChange={handleDiskChange} />

      {/* Media Library Picker */}
      <MediaPickerModal
        isOpen={mediaPickerAction !== null}
        onClose={() => setMediaPickerAction(null)}
        onSelect={(asset) => { applyImageUrl(asset.url, mediaPickerAction); setMediaPickerAction(null) }}
      />

      {/* Gallery Picker */}
      <GalleryPickerModal
        isOpen={galleryPickerAction !== null}
        onClose={() => setGalleryPickerAction(null)}
        onSelect={(url) => { applyImageUrl(url, galleryPickerAction); setGalleryPickerAction(null) }}
      />
    </div>
  )
}
