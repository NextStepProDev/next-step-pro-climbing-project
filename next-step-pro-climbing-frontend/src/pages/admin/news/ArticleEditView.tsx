import { useState, useEffect, useCallback } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { ArrowLeft } from 'lucide-react'
import { adminNewsApi } from '../../../api/client'
import type { NewsDetailAdmin } from '../../../types'
import { ConfirmModal } from '../../../components/ui/ConfirmModal'
import { GalleryPickerModal } from '../../../components/ui/GalleryPickerModal'
import { AlbumPickerModal } from '../../../components/gallery/AdminArticleGallery'
import { MediaPickerModal } from '../../../components/ui/MediaPickerModal'
import { NewsPreviewModal, type PreviewBlock } from '../../../components/ui/NewsPreviewModal'
import { DraftBanner } from '../../../components/ui/DraftBanner'
import { COURSE_CONTENT_LANGUAGES } from '../../../constants/courseLanguages'
import { useRevokePendingPreviewsOnUnmount } from '../../../hooks/useRevokePendingPreviewsOnUnmount'
import { useUnsavedChangesWarning } from '../../../hooks/useUnsavedChangesWarning'
import { useDraft } from '../../../hooks/useDraft'
import { getErrorMessage } from '../../../utils/errors'
import { revokePendingPreviews } from '../../../utils/pendingBlockDraft'
import { type AlbumPickerTarget, type ArticleDraft, type PendingBlock, toArticleDraft } from './articleDraft'
import { normalizeVideoUrlForPreview } from './videoEmbedUrl'
import { useBlockEdits } from './useBlockEdits'
import { MetaSection } from './MetaSection'
import { TranslationSection } from './TranslationSection'
import { ThumbnailSection } from './ThumbnailSection'
import { ContentBlocksSection } from './ContentBlocksSection'
import { SaveBar } from './SaveBar'
import { SyncMediaModal } from './SyncMediaModal'

export function ArticleEditView({
  newsId,
  detail,
  onBack,
}: {
  newsId: string
  detail: NewsDetailAdmin
  onBack: () => void
}) {
  const { t } = useTranslation('admin')
  const queryClient = useQueryClient()

  const invalidate = useCallback(() =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['admin', 'news'] }),
      queryClient.invalidateQueries({ queryKey: ['admin', 'news', newsId] }),
      queryClient.invalidateQueries({ queryKey: ['news'] }),
    ])
  , [queryClient, newsId])

  // ---------- Translation duplication ----------
  const { data: allArticles } = useQuery({
    queryKey: ['admin', 'news', 'translations'],
    queryFn: () => adminNewsApi.getAll(0, 500),
  })

  const existingLanguages = (allArticles?.content ?? [])
    .filter(a => a.translationGroupId === detail.translationGroupId)
    .map(a => a.language)

  const availableTargetLanguages = COURSE_CONTENT_LANGUAGES
    .filter(lang => !existingLanguages.includes(lang.code))

  const duplicateMutation = useMutation({
    mutationFn: (targetLanguage: string) => adminNewsApi.duplicateAsTranslation(newsId, targetLanguage),
    onSuccess: () => {
      invalidate()
      onBack()
    },
  })

  const hasTranslationSiblings = existingLanguages.length > 1

  const syncMediaMutation = useMutation({
    mutationFn: () => adminNewsApi.syncMediaToTranslations(newsId),
    onSuccess: () => {
      invalidate()
    },
  })

  const [showSyncMediaModal, setShowSyncMediaModal] = useState(false)
  const [pendingSyncAction, setPendingSyncAction] = useState<'save' | 'publish' | null>(null)

  const [deleteSingleConfirm, setDeleteSingleConfirm] = useState(false)

  const deleteSingleMutation = useMutation({
    mutationFn: () => adminNewsApi.delete(newsId),
    onSuccess: () => {
      draft.discard()
      invalidate()
      onBack()
    },
  })

  // ---------- Meta state ----------
  const [title, setTitle] = useState(detail.title)
  const [excerpt, setExcerpt] = useState(detail.excerpt ?? '')

  // ---------- Thumbnail state ----------
  const [thumbnailFile, setThumbnailFile] = useState<File | null>(null)
  const [thumbnailPreview, setThumbnailPreview] = useState<string | null>(null)
  const [thumbnailFromLibrary, setThumbnailFromLibrary] = useState<string | null>(null)
  // null = "full image with blurred background" mode, {x,y} = crop mode (object-cover)
  const [focalPoint, setFocalPoint] = useState<{ x: number; y: number } | null>(
    detail.thumbnailFocalPointX != null
      ? { x: detail.thumbnailFocalPointX, y: detail.thumbnailFocalPointY ?? 0.5 }
      : null
  )

  // ---------- Media picker ----------
  const [showMediaPicker, setShowMediaPicker] = useState(false)
  const [pickerTarget, setPickerTarget] = useState<'thumbnail' | 'block'>('block')
  const [showGalleryPicker, setShowGalleryPicker] = useState(false)
  const [albumPickerTarget, setAlbumPickerTarget] = useState<AlbumPickerTarget | null>(null)

  // A function, not a value: pendingBlocks is declared further down this component.
  const albumPickerSelectedId = (): string | null => {
    if (!albumPickerTarget || albumPickerTarget.kind === 'new') return null
    if (albumPickerTarget.kind === 'existing') return blockEdits[albumPickerTarget.blockId]?.albumId ?? null
    const { tempId } = albumPickerTarget
    const pending = pendingBlocks.find((b) => b.tempId === tempId)
    return pending?.type === 'GALLERY' ? pending.albumId : null
  }

  const applyPickedAlbum = (albumId: string) => {
    if (!albumPickerTarget) return
    if (albumPickerTarget.kind === 'new') {
      setPendingBlocks((prev) => [...prev, { type: 'GALLERY', tempId: crypto.randomUUID(), albumId, caption: '' }])
    } else if (albumPickerTarget.kind === 'existing') {
      const { blockId } = albumPickerTarget
      setBlockEdits((prev) => ({ ...prev, [blockId]: { ...prev[blockId], albumId } }))
    } else {
      const { tempId } = albumPickerTarget
      setPendingBlocks((prev) => prev.map((b) => (b.tempId === tempId && b.type === 'GALLERY' ? { ...b, albumId } : b)))
    }
  }

  useEffect(() => {
    return () => {
      if (thumbnailPreview) URL.revokeObjectURL(thumbnailPreview)
    }
  }, [thumbnailPreview])

  // ---------- Block edits (existing blocks, by id) ----------
  const {
    blockEdits,
    setBlockEdits,
    changedBlocks,
    dirty: blockEditsDirty,
    reset: resetBlockEdits,
  } = useBlockEdits(detail.blocks)

  // ---------- Pending new blocks ----------
  const [pendingBlocks, setPendingBlocks] = useState<PendingBlock[]>([])

  useRevokePendingPreviewsOnUnmount(pendingBlocks)

  // ---------- Dirty detection ----------
  const metaDirty = title !== detail.title || excerpt !== (detail.excerpt ?? '')
  const thumbnailDirty = thumbnailFile !== null || thumbnailFromLibrary !== null
  const focalPointDirty = (() => {
    if (!detail.thumbnailUrl && !thumbnailDirty) return false
    const savedX = detail.thumbnailFocalPointX
    if (focalPoint === null && savedX == null) return false
    if (focalPoint === null && savedX != null) return true
    if (focalPoint !== null && savedX == null) return true
    return focalPoint!.x !== savedX || focalPoint!.y !== (detail.thumbnailFocalPointY ?? 0.5)
  })()
  const isDirty = metaDirty || thumbnailDirty || focalPointDirty || blockEditsDirty || pendingBlocks.length > 0

  // The editor's own "back to list" already confirms; this covers a refresh or a closed tab
  useUnsavedChangesWarning(isDirty)

  // ---------- Draft (survives a navbar click, a back gesture, a crash) ----------
  const draft = useDraft<ArticleDraft>({
    scope: `news:${newsId}`,
    value: toArticleDraft({ title, excerpt, blockEdits, pendingBlocks, thumbnailFile, thumbnailFromLibrary, focalPoint }),
    dirty: isDirty,
    baseline: detail.updatedAt,
  })
  const restoreDraft = () => {
    const data = draft.restore()
    if (!data) return
    setTitle(data.title)
    setExcerpt(data.excerpt)
    // Only blocks the article still has: one deleted since the draft has nothing to edit.
    setBlockEdits((prev) => {
      const next = { ...prev }
      for (const [id, edit] of Object.entries(data.blockEdits)) if (id in next) next[id] = edit
      return next
    })
    setPendingBlocks(data.pendingBlocks)
    setThumbnailFromLibrary(data.thumbnailFromLibrary)
    setFocalPoint(data.focalPoint)
  }

  // ---------- Preview ----------
  const [showPreview, setShowPreview] = useState(false)

  const previewBlocks: PreviewBlock[] = [
    ...detail.blocks.map((b) => ({
      tempId: b.id,
      type: b.blockType,
      content: blockEdits[b.id]?.content ?? b.content ?? undefined,
      imageUrl: b.imageUrl ?? undefined,
      caption: blockEdits[b.id]?.caption ?? b.caption ?? undefined,
      albumId: b.blockType === 'GALLERY' ? (blockEdits[b.id]?.albumId ?? b.albumId ?? null) : undefined,
    })),
    ...pendingBlocks.map((b) => ({
      tempId: b.tempId,
      type: b.type,
      content: b.type === 'TEXT' ? b.content : b.type === 'VIDEO_EMBED' ? normalizeVideoUrlForPreview(b.url) : undefined,
      imageUrl: b.type === 'IMAGE' ? (b.imageUrl ?? b.preview) : undefined,
      caption: b.type === 'IMAGE' || b.type === 'GALLERY' ? b.caption || undefined : undefined,
      albumId: b.type === 'GALLERY' ? b.albumId : undefined,
    })),
  ]

  // ---------- Save all ----------
  const [isSaving, setIsSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)

  const performSave = async (syncMedia: boolean) => {
    // 1. Meta
    if (metaDirty) {
      await adminNewsApi.updateMeta(newsId, { title, excerpt })
    }

    // 2. Thumbnail + focal point
    const fpX = focalPoint?.x ?? null
    const fpY = focalPoint?.y ?? null
    if (thumbnailFromLibrary) {
      await adminNewsApi.setThumbnailUrl(newsId, thumbnailFromLibrary)
      await adminNewsApi.updateThumbnailFocalPoint(newsId, fpX, fpY)
      setThumbnailFromLibrary(null)
    } else if (thumbnailFile) {
      await adminNewsApi.uploadThumbnail(newsId, thumbnailFile)
      await adminNewsApi.updateThumbnailFocalPoint(newsId, fpX, fpY)
      setThumbnailFile(null)
      if (thumbnailPreview) {
        URL.revokeObjectURL(thumbnailPreview)
        setThumbnailPreview(null)
      }
    } else if (focalPointDirty) {
      await adminNewsApi.updateThumbnailFocalPoint(newsId, fpX, fpY)
    }

    // 3. Existing block edits
    await Promise.all(
      changedBlocks
        .map((b) => {
          const edit = blockEdits[b.id]
          if (b.blockType === 'TEXT') {
            return adminNewsApi.updateTextBlock(b.id, { content: edit.content ?? '' })
          }
          if (b.blockType === 'VIDEO_EMBED') {
            return adminNewsApi.updateVideoEmbedBlock(b.id, edit.content ?? '')
          }
          if (b.blockType === 'GALLERY') {
            // Unreachable from the editor (the caption field is disabled without an album); kept
            // so a restored draft can never send a request the endpoint would refuse.
            if (!edit.albumId) return Promise.resolve()
            return adminNewsApi.updateGalleryBlock(b.id, edit.albumId, edit.caption || undefined)
          }
          return adminNewsApi.updateImageBlock(b.id, { caption: edit.caption || undefined })
        })
    )

    // 4. New blocks (sequential to preserve order, skip empty text blocks)
    const blocksToSave = pendingBlocks.filter(
      (b) => b.type !== 'TEXT' || b.content.trim().length > 0
    )
    for (const pending of blocksToSave) {
      if (pending.type === 'TEXT') {
        await adminNewsApi.addTextBlock(newsId, { content: pending.content })
      } else if (pending.type === 'VIDEO_EMBED') {
        await adminNewsApi.addVideoEmbedBlock(newsId, pending.url)
      } else if (pending.type === 'GALLERY') {
        await adminNewsApi.addGalleryBlock(newsId, pending.albumId, pending.caption || undefined)
      } else if ((pending.source === 'library' || pending.source === 'gallery') && pending.imageUrl) {
        await adminNewsApi.addImageBlockFromUrl(newsId, pending.imageUrl, pending.caption || undefined)
      } else if (pending.source === 'file' && pending.file) {
        await adminNewsApi.addImageBlock(newsId, pending.file, pending.caption || undefined)
        if (pending.preview) URL.revokeObjectURL(pending.preview)
      }
      // Out of the queue as soon as it is saved: a failure on a later block used to leave the
      // earlier ones queued, and the next "Save" added them to the article a second time.
      setPendingBlocks((prev) => prev.filter((b) => b.tempId !== pending.tempId))
    }

    // 5. Sync media to translations if requested
    if (syncMedia) {
      await syncMediaMutation.mutateAsync()
    }

    const emptyTextBlocks = pendingBlocks.filter(
      (b) => b.type === 'TEXT' && b.content.trim().length === 0
    )
    setPendingBlocks(emptyTextBlocks)
    await invalidate()
  }

  const executeSave = async (syncMedia: boolean) => {
    setIsSaving(true)
    setSaveError(null)
    try {
      await performSave(syncMedia)
      draft.clear()
      if (pendingSyncAction === 'publish') {
        publishMutation.mutate()
      }
      setShowSyncMediaModal(false)
      setPendingSyncAction(null)
      onBack()
    } catch (err) {
      setSaveError(getErrorMessage(err))
      invalidate()
    } finally {
      setIsSaving(false)
    }
  }

  const handleSave = async () => {
    const hasNewMedia = pendingBlocks.some(b => b.type === 'IMAGE' || b.type === 'VIDEO_EMBED' || b.type === 'GALLERY')
    if (hasNewMedia && hasTranslationSiblings) {
      setPendingSyncAction('save')
      setShowSyncMediaModal(true)
      return
    }
    await executeSave(false)
  }

  // ---------- Publish (save if dirty, then publish) ----------
  const handlePublish = async () => {
    const hasNewMedia = pendingBlocks.some(b => b.type === 'IMAGE' || b.type === 'VIDEO_EMBED' || b.type === 'GALLERY')
    if (isDirty && hasNewMedia && hasTranslationSiblings) {
      setPendingSyncAction('publish')
      setShowSyncMediaModal(true)
      return
    }
    if (isDirty) {
      setIsSaving(true)
      setSaveError(null)
      try {
        await performSave(false)
        draft.clear()
      } catch (err) {
        setSaveError(getErrorMessage(err))
        setIsSaving(false)
        invalidate()
        return
      }
      setIsSaving(false)
    }
    publishMutation.mutate()
  }

  // ---------- Cancel (discard local changes) ----------
  const handleCancel = () => {
    setTitle(detail.title)
    setExcerpt(detail.excerpt ?? '')

    if (thumbnailPreview) URL.revokeObjectURL(thumbnailPreview)
    setThumbnailFile(null)
    setThumbnailPreview(null)
    setThumbnailFromLibrary(null)
    setFocalPoint(
      detail.thumbnailFocalPointX != null
        ? { x: detail.thumbnailFocalPointX, y: detail.thumbnailFocalPointY ?? 0.5 }
        : null
    )

    resetBlockEdits()

    revokePendingPreviews(pendingBlocks)
    setPendingBlocks([])
  }

  // ---------- Exit ----------
  const [showExitConfirm, setShowExitConfirm] = useState(false)

  const handleExit = () => {
    if (isDirty) {
      setShowExitConfirm(true)
    } else {
      onBack()
    }
  }

  // ---------- Pending block reorder ----------
  const movePendingBlock = (index: number, direction: 'UP' | 'DOWN') => {
    setPendingBlocks((prev) => {
      const next = [...prev]
      const swapIdx = direction === 'UP' ? index - 1 : index + 1
      if (swapIdx < 0 || swapIdx >= next.length) return prev
      ;[next[index], next[swapIdx]] = [next[swapIdx], next[index]]
      return next
    })
  }

  // ---------- Immediate structural mutations (move/delete) ----------
  const [deleteBlockConfirmId, setDeleteBlockConfirmId] = useState<string | null>(null)

  const moveBlockMutation = useMutation({
    mutationFn: ({ blockId, direction }: { blockId: string; direction: 'UP' | 'DOWN' }) =>
      adminNewsApi.moveBlock(blockId, direction),
    onSuccess: () => invalidate(),
  })

  const deleteBlockMutation = useMutation({
    mutationFn: (blockId: string) => adminNewsApi.deleteBlock(blockId),
    onSuccess: () => {
      invalidate()
      setDeleteBlockConfirmId(null)
    },
  })

  const [deleteThumbnailConfirm, setDeleteThumbnailConfirm] = useState(false)

  const deleteThumbnailMutation = useMutation({
    mutationFn: () => adminNewsApi.deleteThumbnail(newsId),
    onSuccess: () => invalidate(),
  })

  const publishMutation = useMutation({
    mutationFn: () => adminNewsApi.publish(newsId),
    onSuccess: () => invalidate(),
  })

  const unpublishMutation = useMutation({
    mutationFn: () => adminNewsApi.unpublish(newsId),
    onSuccess: () => invalidate(),
  })

  const updatePublishedAtMutation = useMutation({
    mutationFn: (publishedAt: string) => adminNewsApi.updatePublishedAt(newsId, publishedAt),
    onSuccess: () => invalidate(),
  })

  const published = detail.published


  const chooseThumbnailFile = (file: File) => {
    setThumbnailFile(file)
    setThumbnailFromLibrary(null)
    if (thumbnailPreview) URL.revokeObjectURL(thumbnailPreview)
    setThumbnailPreview(URL.createObjectURL(file))
  }

  const clearChosenThumbnail = () => {
    if (thumbnailPreview) URL.revokeObjectURL(thumbnailPreview)
    setThumbnailFile(null)
    setThumbnailPreview(null)
    setThumbnailFromLibrary(null)
  }

  const closeSyncMediaModal = () => {
    setShowSyncMediaModal(false)
    setPendingSyncAction(null)
  }

  // ---------- Render ----------
  return (
    <div className="pb-24 space-y-8">
      {/* Back to the list */}
      <button
        onClick={handleExit}
        className="inline-flex items-center gap-2 text-surface-300 hover:text-surface-100 transition-colors text-sm"
      >
        <ArrowLeft className="h-4 w-4" />
        {t('news.backToList')}
      </button>

      <DraftBanner
        offer={draft.offer}
        onRestore={restoreDraft}
        onDiscard={draft.discard}
        droppedFiles={draft.offer?.data.droppedFiles}
      />

      <MetaSection
        published={published}
        language={detail.language}
        title={title}
        onTitleChange={setTitle}
        excerpt={excerpt}
        onExcerptChange={setExcerpt}
        publishedAt={detail.publishedAt}
        onPublishedAtChange={(isoInstant) => updatePublishedAtMutation.mutate(isoInstant)}
        publishedAtSaving={updatePublishedAtMutation.isPending}
      />

      <TranslationSection
        availableTargetLanguages={availableTargetLanguages}
        onDuplicate={(targetLanguage) => duplicateMutation.mutate(targetLanguage)}
        duplicating={duplicateMutation.isPending}
        duplicateError={duplicateMutation.isError ? duplicateMutation.error : null}
        hasTranslationSiblings={hasTranslationSiblings}
        language={detail.language}
        onDeleteVersion={() => setDeleteSingleConfirm(true)}
      />

      <ThumbnailSection
        thumbnailUrl={detail.thumbnailUrl}
        preview={thumbnailPreview}
        fromLibrary={thumbnailFromLibrary}
        hasFile={thumbnailFile !== null}
        focalPoint={focalPoint}
        onFocalPointChange={setFocalPoint}
        onFileChosen={chooseThumbnailFile}
        onClear={clearChosenThumbnail}
        onPickLibrary={() => { setPickerTarget('thumbnail'); setShowMediaPicker(true) }}
        onPickGallery={() => { setPickerTarget('thumbnail'); setShowGalleryPicker(true) }}
        onDelete={() => setDeleteThumbnailConfirm(true)}
        deleting={deleteThumbnailMutation.isPending}
      />

      <ContentBlocksSection
        blocks={detail.blocks}
        blockEdits={blockEdits}
        onBlockEdit={(blockId, edit) => setBlockEdits((prev) => ({ ...prev, [blockId]: edit }))}
        onMoveBlock={(blockId, direction) => moveBlockMutation.mutate({ blockId, direction })}
        onDeleteBlock={setDeleteBlockConfirmId}
        pendingBlocks={pendingBlocks}
        setPendingBlocks={setPendingBlocks}
        onMovePendingBlock={movePendingBlock}
        onPickAlbum={setAlbumPickerTarget}
        onPickLibrary={() => { setPickerTarget('block'); setShowMediaPicker(true) }}
        onPickGallery={() => { setPickerTarget('block'); setShowGalleryPicker(true) }}
      />

      <SaveBar
        saveError={saveError}
        isDirty={isDirty}
        isSaving={isSaving}
        published={published}
        onPreview={() => setShowPreview(true)}
        onCancel={handleCancel}
        onUnpublish={() => unpublishMutation.mutate()}
        unpublishing={unpublishMutation.isPending}
        onSave={handleSave}
        onPublish={handlePublish}
        publishing={publishMutation.isPending}
      />

      {/* Confirm: delete block */}
      <ConfirmModal
        isOpen={!!deleteBlockConfirmId}
        title={t('news.deleteBlockConfirmTitle')}
        message={t('news.deleteBlockConfirmMessage')}
        confirmText={t('news.delete')}
        onConfirm={() => deleteBlockConfirmId && deleteBlockMutation.mutate(deleteBlockConfirmId)}
        onClose={() => setDeleteBlockConfirmId(null)}
      />

      {/* Confirm: delete the thumbnail */}
      <ConfirmModal
        isOpen={deleteThumbnailConfirm}
        title={t('news.deleteThumbnailConfirmTitle')}
        message={t('news.deleteThumbnailConfirmMessage')}
        confirmText={t('news.deleteThumbnail')}
        onConfirm={() => deleteThumbnailMutation.mutate()}
        onClose={() => setDeleteThumbnailConfirm(false)}
      />

      {/* Confirm: leave without saving */}
      <ConfirmModal
        isOpen={showExitConfirm}
        title={t('news.exitConfirmTitle')}
        message={t('news.exitConfirmMessage')}
        confirmText={t('news.exitConfirm')}
        onConfirm={() => {
          draft.discard()
          onBack()
        }}
        onClose={() => setShowExitConfirm(false)}
      />

      {/* Confirm: delete a single language version */}
      <ConfirmModal
        isOpen={deleteSingleConfirm}
        title={t('news.deleteSingleConfirmTitle')}
        message={t('news.deleteSingleConfirmMessage', { lang: detail.language.toUpperCase() })}
        confirmText={t('news.delete')}
        onConfirm={() => deleteSingleMutation.mutate()}
        onClose={() => setDeleteSingleConfirm(false)}
      />

      <SyncMediaModal
        isOpen={showSyncMediaModal}
        onClose={closeSyncMediaModal}
        saveError={saveError}
        isSaving={isSaving}
        syncing={syncMediaMutation.isPending}
        onSave={executeSave}
      />

      {/* Article preview */}
      <NewsPreviewModal
        isOpen={showPreview}
        onClose={() => setShowPreview(false)}
        title={title}
        excerpt={excerpt}
        thumbnailUrl={thumbnailPreview ?? thumbnailFromLibrary ?? detail.thumbnailUrl ?? null}
        focalPoint={focalPoint}
        blocks={previewBlocks}
      />

      {/* Media picker */}
      <MediaPickerModal
        isOpen={showMediaPicker}
        onClose={() => setShowMediaPicker(false)}
        onSelect={(asset) => {
          if (pickerTarget === 'thumbnail') {
            if (thumbnailPreview) URL.revokeObjectURL(thumbnailPreview)
            setThumbnailFile(null)
            setThumbnailPreview(null)
            setThumbnailFromLibrary(asset.url)
          } else {
            setPendingBlocks((prev) => [
              ...prev,
              { type: 'IMAGE', tempId: crypto.randomUUID(), source: 'library', imageUrl: asset.url, caption: '' },
            ])
          }
        }}
      />

      {/* Album picker (gallery block) */}
      {albumPickerTarget !== null && (
        <AlbumPickerModal
          isOpen
          onClose={() => setAlbumPickerTarget(null)}
          onSelect={(album) => applyPickedAlbum(album.id)}
          selectedId={albumPickerSelectedId()}
        />
      )}

      {/* Gallery picker */}
      <GalleryPickerModal
        isOpen={showGalleryPicker}
        onClose={() => setShowGalleryPicker(false)}
        onSelect={(photoUrl) => {
          if (pickerTarget === 'thumbnail') {
            if (thumbnailPreview) URL.revokeObjectURL(thumbnailPreview)
            setThumbnailFile(null)
            setThumbnailPreview(null)
            setThumbnailFromLibrary(photoUrl)
          } else {
            setPendingBlocks((prev) => [
              ...prev,
              { type: 'IMAGE', tempId: crypto.randomUUID(), source: 'gallery', imageUrl: photoUrl, caption: '' },
            ])
          }
        }}
      />

    </div>
  )
}
