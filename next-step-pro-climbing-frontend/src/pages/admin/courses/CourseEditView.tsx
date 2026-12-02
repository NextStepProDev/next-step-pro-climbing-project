import { useState, useEffect, useCallback } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { ArrowLeft } from 'lucide-react'
import { adminCoursesApi } from '../../../api/client'
import type { CourseDetailAdmin } from '../../../types'
import { ConfirmModal } from '../../../components/ui/ConfirmModal'
import { CoursePreviewModal, type CoursePreviewBlock } from '../../../components/ui/CoursePreviewModal'
import { GalleryPickerModal } from '../../../components/ui/GalleryPickerModal'
import { MediaPickerModal } from '../../../components/ui/MediaPickerModal'
import { DraftBanner } from '../../../components/ui/DraftBanner'
import { COURSE_CONTENT_LANGUAGES } from '../../../constants/courseLanguages'
import { useRevokePendingPreviewsOnUnmount } from '../../../hooks/useRevokePendingPreviewsOnUnmount'
import { useUnsavedChangesWarning } from '../../../hooks/useUnsavedChangesWarning'
import { useDraft } from '../../../hooks/useDraft'
import { getErrorMessage } from '../../../utils/errors'
import { revokePendingPreviews } from '../../../utils/pendingBlockDraft'
import { type CourseDraft, type PendingBlock, toCourseDraft } from './courseDraft'
import { useBlockEdits } from './useBlockEdits'
import { MetaSection } from './MetaSection'
import { TranslationSection } from './TranslationSection'
import { ThumbnailSection } from './ThumbnailSection'
import { ContentBlocksSection } from './ContentBlocksSection'
import { SaveBar } from './SaveBar'
import { SyncMediaModal } from './SyncMediaModal'

// ==================== Edit view ====================

export function CourseEditView({
  courseId,
  detail,
  onBack,
  onNavigateToCourse,
}: {
  courseId: string
  detail: CourseDetailAdmin
  onBack: () => void
  onNavigateToCourse: (courseId: string) => void
}) {
  const { t } = useTranslation('admin')
  const queryClient = useQueryClient()

  const invalidate = useCallback(() =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['admin', 'courses'] }),
      queryClient.invalidateQueries({ queryKey: ['admin', 'courses', courseId] }),
      queryClient.invalidateQueries({ queryKey: ['courses'] }),
    ])
  , [queryClient, courseId])

  // ---------- Meta state ----------
  const [title, setTitle] = useState(detail.title)
  const [price, setPrice] = useState(detail.price ?? '')

  // ---------- Thumbnail state ----------
  const [thumbnailFile, setThumbnailFile] = useState<File | null>(null)
  const [thumbnailPreview, setThumbnailPreview] = useState<string | null>(null)
  const [thumbnailFromLibrary, setThumbnailFromLibrary] = useState<string | null>(null)
  const [focalPoint, setFocalPoint] = useState<{ x: number; y: number }>({
    x: detail.thumbnailFocalPointX ?? 0.5,
    y: detail.thumbnailFocalPointY ?? 0.5,
  })

  // ---------- Media picker ----------
  const [showMediaPicker, setShowMediaPicker] = useState(false)
  const [pickerTarget, setPickerTarget] = useState<'thumbnail' | 'block'>('block')
  const [showGalleryPicker, setShowGalleryPicker] = useState(false)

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
  const metaDirty = title !== detail.title || price !== (detail.price ?? '')
  const thumbnailDirty = thumbnailFile !== null || thumbnailFromLibrary !== null
  const focalPointDirty = detail.thumbnailUrl != null &&
    (focalPoint.x !== (detail.thumbnailFocalPointX ?? 0.5) ||
     focalPoint.y !== (detail.thumbnailFocalPointY ?? 0.5))
  const isDirty = metaDirty || thumbnailDirty || focalPointDirty || blockEditsDirty || pendingBlocks.length > 0

  // The editor's own "back to list" already confirms; this covers a refresh or a closed tab
  useUnsavedChangesWarning(isDirty)

  // ---------- Draft (survives a navbar click, a back gesture, a crash) ----------
  const draft = useDraft<CourseDraft>({
    scope: `course:${courseId}`,
    value: toCourseDraft({ title, price, blockEdits, pendingBlocks, thumbnailFile, thumbnailFromLibrary, focalPoint }),
    dirty: isDirty,
    baseline: detail.updatedAt,
  })
  const restoreDraft = () => {
    const data = draft.restore()
    if (!data) return
    setTitle(data.title)
    setPrice(data.price)
    // Only blocks the course still has: one deleted since the draft has nothing to edit.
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

  const previewBlocks: CoursePreviewBlock[] = [
    ...detail.blocks.map((b) => ({
      tempId: b.id,
      type: b.blockType as 'TEXT' | 'IMAGE',
      content: blockEdits[b.id]?.content ?? b.content ?? undefined,
      imageUrl: b.imageUrl ?? undefined,
      caption: blockEdits[b.id]?.caption ?? b.caption ?? undefined,
    })),
    ...pendingBlocks.map((b) => ({
      tempId: b.tempId,
      type: b.type,
      content: b.type === 'TEXT' ? b.content : undefined,
      imageUrl: b.type === 'IMAGE' ? (b.imageUrl ?? b.preview) : undefined,
      caption: b.type === 'IMAGE' ? b.caption : undefined,
    })),
  ]

  // ---------- Save all ----------
  const [isSaving, setIsSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)

  const performSave = async (syncMedia: boolean) => {
    // 1. Meta
    if (metaDirty) {
      await adminCoursesApi.updateMeta(courseId, { title, price })
    }

    // 2. Thumbnail + focal point (always together with a new file)
    if (thumbnailFromLibrary) {
      await adminCoursesApi.setThumbnailUrl(courseId, thumbnailFromLibrary)
      await adminCoursesApi.updateThumbnailFocalPoint(courseId, focalPoint.x, focalPoint.y)
      setThumbnailFromLibrary(null)
    } else if (thumbnailFile) {
      await adminCoursesApi.uploadThumbnail(courseId, thumbnailFile)
      await adminCoursesApi.updateThumbnailFocalPoint(courseId, focalPoint.x, focalPoint.y)
      setThumbnailFile(null)
      if (thumbnailPreview) {
        URL.revokeObjectURL(thumbnailPreview)
        setThumbnailPreview(null)
      }
    } else if (focalPointDirty) {
      await adminCoursesApi.updateThumbnailFocalPoint(courseId, focalPoint.x, focalPoint.y)
    }

    // 3. Existing block edits
    await Promise.all(
      changedBlocks
        .map((b) => {
          const edit = blockEdits[b.id]
          if (b.blockType === 'TEXT') {
            return adminCoursesApi.updateTextBlock(b.id, { content: edit.content ?? '' })
          }
          return adminCoursesApi.updateImageBlock(b.id, { caption: edit.caption || undefined })
        })
    )

    // 4. New blocks (sequential to preserve order, skip empty text blocks)
    const blocksToSave = pendingBlocks.filter(
      (b) => b.type !== 'TEXT' || b.content.trim().length > 0
    )
    for (const pending of blocksToSave) {
      if (pending.type === 'TEXT') {
        await adminCoursesApi.addTextBlock(courseId, { content: pending.content })
      } else if ((pending.source === 'library' || pending.source === 'gallery') && pending.imageUrl) {
        await adminCoursesApi.addImageBlockFromUrl(courseId, pending.imageUrl, pending.caption || undefined)
      } else if (pending.source === 'file' && pending.file) {
        await adminCoursesApi.addImageBlock(courseId, pending.file, pending.caption || undefined)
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
        await publishMutation.mutateAsync()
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

  const handleSave = async ({ goBack = false } = {}) => {
    const hasNewMedia = pendingBlocks.some(b => b.type === 'IMAGE')
    if (hasNewMedia && hasTranslationSiblings) {
      setPendingSyncAction('save')
      setShowSyncMediaModal(true)
      return
    }
    setIsSaving(true)
    setSaveError(null)
    try {
      await performSave(false)
      draft.clear()
      if (goBack) onBack()
    } catch (err) {
      setSaveError(getErrorMessage(err))
      invalidate()
    } finally {
      setIsSaving(false)
    }
  }

  // ---------- Publish (save if dirty, then publish) ----------
  const handlePublish = async () => {
    const hasNewMedia = pendingBlocks.some(b => b.type === 'IMAGE')
    if (isDirty && hasNewMedia && hasTranslationSiblings) {
      setPendingSyncAction('publish')
      setShowSyncMediaModal(true)
      return
    }
    setIsSaving(true)
    setSaveError(null)
    try {
      if (isDirty) {
        await performSave(false)
        draft.clear()
      }
      await publishMutation.mutateAsync()
      onBack()
    } catch (err) {
      setSaveError(getErrorMessage(err))
      invalidate()
    } finally {
      setIsSaving(false)
    }
  }

  // ---------- Cancel (discard local changes) ----------
  const handleCancel = () => {
    setTitle(detail.title)
    setPrice(detail.price ?? '')

    if (thumbnailPreview) URL.revokeObjectURL(thumbnailPreview)
    setThumbnailFile(null)
    setThumbnailPreview(null)
    setThumbnailFromLibrary(null)
    setFocalPoint({ x: detail.thumbnailFocalPointX ?? 0.5, y: detail.thumbnailFocalPointY ?? 0.5 })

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

  // ---------- Immediate structural mutations (move/delete) ----------
  const [deleteBlockConfirmId, setDeleteBlockConfirmId] = useState<string | null>(null)

  const moveBlockMutation = useMutation({
    mutationFn: ({ blockId, direction }: { blockId: string; direction: 'UP' | 'DOWN' }) =>
      adminCoursesApi.moveBlock(blockId, direction),
    onSuccess: () => invalidate(),
  })

  const deleteBlockMutation = useMutation({
    mutationFn: (blockId: string) => adminCoursesApi.deleteBlock(blockId),
    onSuccess: () => {
      invalidate()
      setDeleteBlockConfirmId(null)
    },
  })

  const [deleteThumbnailConfirm, setDeleteThumbnailConfirm] = useState(false)

  const deleteThumbnailMutation = useMutation({
    mutationFn: () => adminCoursesApi.deleteThumbnail(courseId),
    onSuccess: () => invalidate(),
  })

  const publishMutation = useMutation({
    mutationFn: () => adminCoursesApi.publish(courseId),
    onSuccess: () => invalidate(),
  })

  const unpublishMutation = useMutation({
    mutationFn: () => adminCoursesApi.unpublish(courseId),
    onSuccess: () => invalidate(),
  })

  const published = detail.published

  // ---------- Duplicate as translation ----------
  const { data: allCourses } = useQuery({
    queryKey: ['admin', 'courses'],
    queryFn: () => adminCoursesApi.getAll(),
  })

  const existingLanguages = (allCourses ?? [])
    .filter(c => c.translationGroupId === detail.translationGroupId)
    .map(c => c.language)

  const availableTargetLanguages = COURSE_CONTENT_LANGUAGES.filter(
    lang => !existingLanguages.includes(lang.code)
  )

  const duplicateMutation = useMutation({
    mutationFn: ({ targetLanguage }: { targetLanguage: string }) =>
      adminCoursesApi.duplicateAsTranslation(courseId, targetLanguage),
    onSuccess: (newCourse) => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'courses'] })
      onNavigateToCourse(newCourse.id)
    },
  })

  const hasTranslationSiblings = existingLanguages.length > 1

  const syncMediaMutation = useMutation({
    mutationFn: () => adminCoursesApi.syncMediaToTranslations(courseId),
    onSuccess: () => {
      invalidate()
    },
  })

  const [showSyncMediaModal, setShowSyncMediaModal] = useState(false)
  const [pendingSyncAction, setPendingSyncAction] = useState<'save' | 'publish' | null>(null)

  const [deleteSingleConfirm, setDeleteSingleConfirm] = useState(false)

  const deleteSingleMutation = useMutation({
    mutationFn: () => adminCoursesApi.delete(courseId),
    onSuccess: () => {
      draft.discard()
      invalidate()
      onBack()
    },
  })

  // ---------- Render ----------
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

  return (
    <div className="pb-24 space-y-8">
      {/* Back to the list */}
      <button
        onClick={handleExit}
        className="inline-flex items-center gap-2 text-surface-300 hover:text-surface-100 transition-colors text-sm"
      >
        <ArrowLeft className="h-4 w-4" />
        {t('courses.backToList')}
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
        price={price}
        onPriceChange={setPrice}
      />

      <TranslationSection
        availableTargetLanguages={availableTargetLanguages}
        onDuplicate={(targetLanguage) => duplicateMutation.mutate({ targetLanguage })}
        duplicating={duplicateMutation.isPending}
        duplicateError={duplicateMutation.isError ? duplicateMutation.error : null}
        isDirty={isDirty}
        hasTranslationSiblings={hasTranslationSiblings}
        language={detail.language}
        onDeleteVersion={() => setDeleteSingleConfirm(true)}
      />

      <ThumbnailSection
        thumbnailUrl={detail.thumbnailUrl}
        thumbnailFilename={detail.thumbnailFilename}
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
        title={t('courses.deleteBlockConfirmTitle')}
        message={t('courses.deleteBlockConfirmMessage')}
        confirmText={t('courses.delete')}
        onConfirm={() => deleteBlockConfirmId && deleteBlockMutation.mutate(deleteBlockConfirmId)}
        onClose={() => setDeleteBlockConfirmId(null)}
      />

      {/* Confirm: delete the thumbnail */}
      <ConfirmModal
        isOpen={deleteThumbnailConfirm}
        title={t('courses.deleteThumbnailConfirmTitle')}
        message={t('courses.deleteThumbnailConfirmMessage')}
        confirmText={t('courses.deleteThumbnail')}
        onConfirm={() => deleteThumbnailMutation.mutate()}
        onClose={() => setDeleteThumbnailConfirm(false)}
      />

      {/* Confirm: leave without saving */}
      <ConfirmModal
        isOpen={showExitConfirm}
        title={t('courses.exitConfirmTitle')}
        message={t('courses.exitConfirmMessage')}
        confirmText={t('courses.exitConfirm')}
        onConfirm={() => {
          draft.discard()
          onBack()
        }}
        onClose={() => setShowExitConfirm(false)}
      />

      {/* Course preview */}
      <CoursePreviewModal
        isOpen={showPreview}
        onClose={() => setShowPreview(false)}
        title={title}
        price={price}
        thumbnailUrl={thumbnailPreview ?? thumbnailFromLibrary ?? detail.thumbnailUrl ?? null}
        focalPoint={(!thumbnailPreview && !thumbnailFromLibrary) ? focalPoint : undefined}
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

      {/* Confirm: delete a single language version */}
      <ConfirmModal
        isOpen={deleteSingleConfirm}
        title={t('courses.deleteSingleConfirmTitle')}
        message={t('courses.deleteSingleConfirmMessage', { lang: detail.language.toUpperCase() })}
        confirmText={t('courses.delete')}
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
    </div>
  )
}
