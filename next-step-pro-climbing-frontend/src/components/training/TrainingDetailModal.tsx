import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, Copy, CopyPlus, ExternalLink, FileText, LayoutTemplate, Paperclip, Pencil, Scissors, Trash2, RotateCcw, UserCog, User as UserIcon } from 'lucide-react'
import { format } from 'date-fns'
import clsx from 'clsx'
import { Modal } from '../ui/Modal'
import { Button } from '../ui/Button'
import { ConfirmModal } from '../ui/ConfirmModal'
import { RichTextEditor } from '../ui/RichTextEditor'
import { RpePicker } from './RpePicker'
import { CommentThread } from './CommentThread'
import { PrivateImage, PrivateFileCard } from './PrivateFile'
import { isImageType } from '../../utils/mediaTypes'
import { decodeHtmlEntities } from '../../utils/htmlEntities'
import { renderRichText } from '../../utils/renderRichText'
import { useDateLocale } from '../../utils/dateFnsLocale'
import { useChildDirty } from '../../hooks/useChildDirty'
import { nowInWarsaw, parseCalendarDate, parseCalendarDateTime, todayInWarsaw } from '../../utils/calendarDate'
import { AdminPrivateNote } from '../admin/AdminPrivateNote'
import type { TrainingCalendarAdapter } from './trainingCalendarAdapter'
import type { PersonalTraining, PersonalTrainingStatus, TrainingAttachment } from '../../types'

interface TrainingDetailModalProps {
  training: PersonalTraining | null
  onClose: () => void
  api: TrainingCalendarAdapter
  // Coach view: completion is read-only (athlete's feedback), provenance badge inverted
  isCoachView?: boolean
  onEdit: (training: PersonalTraining) => void
  onDuplicate: (training: PersonalTraining) => void
  // Arm the calendar clipboard from the card. Always offered here — on touch it is the only
  // place these live, and on a mouse it is a second, deliberate path next to the hover chips.
  onCopy?: (training: PersonalTraining) => void
  onCut?: (training: PersonalTraining) => void
  // Coach only: the template library is theirs, so the athlete is never offered this
  onSaveAsTemplate?: (training: PersonalTraining) => void
  onDelete: (training: PersonalTraining) => void
  // Returns a promise so the completion form can stay open (and surface the error) on failure.
  onComplete?: (training: PersonalTraining, data: { feedback?: string; rpe?: number }) => void | Promise<unknown>
  onUncomplete?: (training: PersonalTraining) => void
  mutating?: boolean
  /**
   * The entry is no longer in the calendar's range — the other side moved or deleted it while this
   * was open. The card stays on screen showing the last version it saw, because closing itself
   * would take whatever was being typed with it.
   */
  vanished?: boolean
  // Coach view of an athlete who has not (re)consented: the server refuses the thread, so it is
  // replaced by a sentence saying why instead of an error under every entry.
  threadHidden?: boolean
  onCommentPosted?: () => void
  // Backend rejection of delete/complete/uncomplete — shown above the footer
  errorMessage?: string | null
}

// Completion is only possible once the training has started — and the backend asks the same
// question of the Warsaw clock, so this one must too. Asking the device clock is how an
// athlete abroad ends up either without the button hours after the server would take the
// click, or with a button whose click comes back "cannot complete a future training".
function hasStarted(training: PersonalTraining): boolean {
  // Untimed ("all-day") training counts as started from the beginning of its day
  if (training.startTime == null) return training.date <= todayInWarsaw()
  return parseCalendarDateTime(training.date, training.startTime) <= nowInWarsaw()
}

function statusChip(status: PersonalTrainingStatus): string {
  switch (status) {
    case 'COMPLETED':
      return 'bg-green-500/20 text-green-300 border-green-500/40'
    case 'MISSED':
      return 'bg-rose-500/15 text-rose-300/90 border-rose-500/40'
    default:
      return 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40'
  }
}

export function TrainingDetailModal({
  training, onClose, api, isCoachView, onEdit, onDuplicate, onCopy, onCut, onSaveAsTemplate, onDelete,
  onComplete, onUncomplete, mutating, vanished, threadHidden, onCommentPosted, errorMessage,
}: TrainingDetailModalProps) {
  const { t } = useTranslation('training')
  const locale = useDateLocale()

  const [confirmDelete, setConfirmDelete] = useState(false)
  const [completionOpen, setCompletionOpen] = useState(false)
  const [feedback, setFeedback] = useState('')
  const [rpe, setRpe] = useState<number | null>(null)
  // What the thread below would lose: a typed message, a staged file, an open correction.
  const [threadDirty, reportThreadDirty] = useChildDirty(!!training)
  // The coach's note, which is the fourth thing on this screen somebody can be halfway through.
  const [noteDirty, reportNoteDirty] = useChildDirty(!!training)
  // The completion form, snapshotted against the values it opened with — editing an existing
  // completion starts populated, so "opened" is not the same as "empty".
  const [completionBaseline, setCompletionBaseline] = useState({ feedback: '', rpe: null as number | null })

  /**
   * Everything above belongs to ONE entry, and this modal is rendered once by the section and
   * handed a different entry each time — `training = null` makes it render nothing, it does not
   * unmount it. Reproduced: a completion half filled in on one training came back over the next
   * one with its RPE and notes already in the fields, one click from being filed against it.
   *
   * Render-phase reset, the supported way to adjust state when a prop changes — the same pattern
   * `Modal` uses for its own pending confirmation, and the twin of the resets in the two calendar
   * modals.
   */
  const [prevTrainingId, setPrevTrainingId] = useState<string | null>(training?.id ?? null)
  if ((training?.id ?? null) !== prevTrainingId) {
    setPrevTrainingId(training?.id ?? null)
    setConfirmDelete(false)
    setCompletionOpen(false)
    setFeedback('')
    setRpe(null)
    setCompletionBaseline({ feedback: '', rpe: null })
  }

  if (!training) return null

  const statusLabel = t(`status.${training.status.toLowerCase()}`)
  // A task is ticked off, never rated: "how hard was staying under 2200 kcal" is a question
  // about nothing, and an answer would land in the RPE averages. The backend rejects one too.
  const isTask = training.kind === 'TASK'

  const openCompletionForm = () => {
    const seed = { feedback: training.feedback ? decodeHtmlEntities(training.feedback) : '', rpe: training.rpe }
    setFeedback(seed.feedback)
    setRpe(seed.rpe)
    setCompletionBaseline(seed)
    setCompletionOpen(true)
  }

  /**
   * Read at the moment of the click, not from a prop captured a render earlier — the reason
   * `Modal` takes a getter at all (see useChildDirty).
   *
   * This modal hosts four separate pieces of unsaved work at once: a completion the athlete is
   * filling in, a message being typed, a correction to a message already sent, and the coach's
   * private note. Escape, the backdrop and the X threw away all four without asking.
   */
  const hasUnsavedWork = () =>
    threadDirty()
    || noteDirty()
    || (completionOpen && (feedback !== completionBaseline.feedback || rpe !== completionBaseline.rpe))

  const saveCompletion = async () => {
    try {
      // Wait for the backend to confirm the write before collapsing the form. On failure
      // the form stays open with the error next to Save, so a failed save can't be mistaken
      // for a successful one (the training also stays visibly not-completed).
      await onComplete?.(training, {
        feedback: feedback.trim() || undefined,
        rpe: isTask ? undefined : (rpe ?? undefined),
      })
      setCompletionOpen(false)
    } catch {
      // Error is surfaced via the errorMessage prop; keep the form open for a retry.
    }
  }

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={decodeHtmlEntities(training.title)}
      size="lg"
      confirmClose={hasUnsavedWork}
    >
      <div className="space-y-5">
        {/* Said plainly rather than by closing the card: the other side can move or delete an entry
            while this is open, and a modal that disappears mid-sentence takes the message being
            typed with it. What is shown below is the last version this card saw. */}
        {vanished && (
          <p
            role="alert"
            className="text-sm text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-lg px-3 py-2"
          >
            {t('detail.vanished')}
          </p>
        )}

        {/* Header: date, time, status, provenance */}
        <div className="flex flex-wrap items-center gap-2">
          <span className={clsx('px-2 py-0.5 text-xs font-medium border rounded-full', statusChip(training.status))}>
            {statusLabel}
          </span>
          <span className="text-sm text-surface-300 capitalize">
            {format(parseCalendarDate(training.date), 'EEEE, d MMMM yyyy', { locale })}
          </span>
          {training.startTime && training.endTime ? (
            <span className="text-sm text-surface-400">
              {training.startTime.slice(0, 5)} - {training.endTime.slice(0, 5)}
            </span>
          ) : (
            <span className="text-sm text-surface-400">{t('detail.allDay')}</span>
          )}
          <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] text-surface-400 bg-surface-800 border border-surface-700 rounded-full">
            {training.createdByAdmin ? <UserCog className="w-3 h-3" /> : <UserIcon className="w-3 h-3" />}
            {training.createdByAdmin ? t('detail.addedByCoach') : t('detail.addedByAthlete')}
          </span>
        </div>

        {training.description && (
          // A div, not a p: the renderer emits lists and headings, and a <p> may not contain
          // block elements — the browser would close it early and orphan the rest of the plan.
          // decode first, because the backend escaped on write and renderRichText escapes again.
          <div
            className="text-sm text-surface-300 whitespace-pre-wrap"
            dangerouslySetInnerHTML={{ __html: renderRichText(decodeHtmlEntities(training.description)) }}
          />
        )}

        {/* Materials: embedded YouTube/Instagram players + plain link cards */}
        {training.attachments.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-sm font-medium text-surface-300">
              <Paperclip className="w-4 h-4 text-surface-400" />
              {t('detail.materials')}
            </div>
            {training.attachments.map((att) => (
              <MaterialItem key={att.id} attachment={att} />
            ))}
          </div>
        )}

        {/* Completion */}
        <div className="p-3 bg-surface-800/60 border border-surface-700 rounded-lg space-y-3">
          {training.status === 'COMPLETED' && !completionOpen ? (
            <>
              <div className="flex items-center gap-2 text-green-300 text-sm font-medium">
                <Check className="w-4 h-4" />
                {t('completion.completedAt')}
                {training.completedAt && (
                  <span className="text-surface-400 font-normal">
                    {format(new Date(training.completedAt), 'dd.MM.yyyy HH:mm')}
                  </span>
                )}
                {training.rpe != null && (
                  <span className="ml-auto px-2 py-0.5 text-xs bg-surface-700 rounded-full">RPE {training.rpe}/10</span>
                )}
              </div>
              {training.feedback ? (
                <div className="text-sm text-surface-300">
                  {isCoachView && <span className="block text-xs text-surface-500 mb-0.5">{t('completion.athleteFeedback')}</span>}
                  <div className="whitespace-pre-wrap" dangerouslySetInnerHTML={{ __html: renderRichText(decodeHtmlEntities(training.feedback)) }} />
                </div>
              ) : (
                isCoachView && <p className="text-sm text-surface-500">{t('completion.noFeedback')}</p>
              )}
              {!isCoachView && (
                <div className="flex gap-2">
                  <Button size="sm" variant="secondary" onClick={openCompletionForm}>
                    <Pencil className="w-3.5 h-3.5 mr-1" />
                    {t('completion.edit')}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => onUncomplete?.(training)} loading={mutating}>
                    <RotateCcw className="w-3.5 h-3.5 mr-1" />
                    {t('completion.undo')}
                  </Button>
                </div>
              )}
            </>
          ) : !isCoachView && completionOpen ? (
            <div className="space-y-3">
              <div>
                <label htmlFor="training-detail-feedback" className="block text-sm text-surface-400 mb-1">{t('completion.feedback')}</label>
                <RichTextEditor
                  id="training-detail-feedback"
                  value={feedback}
                  onChange={setFeedback}
                  maxLength={2000}
                  rows={4}
                  placeholder={t('completion.feedbackPlaceholder')}
                  inputClassName="w-full bg-surface-800 border border-surface-600 rounded-b px-3 py-2 text-sm text-surface-100 resize-y focus:outline-none focus:border-primary-500"
                />
              </div>
              {!isTask && (
                <>
                  <RpePicker value={rpe} onChange={setRpe} />
                  {rpe == null && <p className="text-xs text-amber-400/80">{t('completion.rpeRequired')}</p>}
                </>
              )}
              {/* Prominent, right where the eye is when clicking Save — a failed save must not slip past unnoticed */}
              {errorMessage && (
                <p className="text-sm text-rose-300 bg-rose-500/10 border border-rose-500/40 rounded-lg px-3 py-2">
                  {errorMessage}
                </p>
              )}
              <div className="flex justify-end gap-2">
                <Button size="sm" variant="secondary" onClick={() => setCompletionOpen(false)}>
                  {t('form.cancel')}
                </Button>
                <Button size="sm" variant="primary" onClick={saveCompletion} loading={mutating} disabled={!isTask && rpe == null}>
                  {t('completion.save')}
                </Button>
              </div>
            </div>
          ) : !isCoachView && hasStarted(training) ? (
            <Button variant="primary" size="sm" onClick={openCompletionForm}>
              <Check className="w-4 h-4 mr-1" />
              {t('completion.markDone')}
            </Button>
          ) : !isCoachView ? (
            <p className="text-sm text-surface-500">{t('completion.availableAfterStart')}</p>
          ) : (
            <p className="text-sm text-surface-500">{statusLabel}</p>
          )}
        </div>

        {/* Comment thread */}
        {threadHidden ? (
          <p className="text-sm text-surface-400">{t('consentPending.thread')}</p>
        ) : (
          <CommentThread
            // One mount per conversation: the composer seeds itself from that thread's draft once
            key={training.id}
            target={{ kind: 'training', id: training.id }}
            api={api}
            onPosted={onCommentPosted}
            onDirtyChange={reportThreadDirty}
          />
        )}

        {/* Delete/uncomplete errors (no form open); the completion form renders its own error inline */}
        {errorMessage && !completionOpen && (
          <p className="text-sm text-rose-400/80">{errorMessage}</p>
        )}

        {/* Footer: reuse / edit / delete. Dismissing lives in the header, which stays pinned
            while this scrolls — a second close down here would just be the same door twice.
            flex-wrap is load-bearing, not tidiness: with justify-end an overflowing row spills
            past the START edge, which no scrollbar can reach — buttons on a phone ended up
            sliced with no way to see or tap the rest. */}
        <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-surface-800">
          <Button variant="secondary" size="sm" onClick={() => onDuplicate(training)}>
            <CopyPlus className="w-3.5 h-3.5 mr-1" />
            {t('detail.duplicate')}
          </Button>
          {/* The clipboard, from inside the card. On a touch screen this is the ONLY way to arm
              it: the micro-buttons that used to sit on the entry were tapped by people aiming at
              the entry itself, and an armed clipboard used to swallow every following tap. */}
          {onCopy && (
            <Button variant="secondary" size="sm" onClick={() => onCopy(training)}>
              <Copy className="w-3.5 h-3.5 mr-1" />
              {t('clipboard.copy')}
            </Button>
          )}
          {/* Completed entries are history: they may be re-planned forward, never moved away */}
          {onCut && training.status !== 'COMPLETED' && (
            <Button variant="secondary" size="sm" onClick={() => onCut(training)}>
              <Scissors className="w-3.5 h-3.5 mr-1" />
              {t('clipboard.cut')}
            </Button>
          )}
          {onSaveAsTemplate && (
            <Button variant="secondary" size="sm" onClick={() => onSaveAsTemplate(training)}>
              <LayoutTemplate className="w-3.5 h-3.5 mr-1" />
              {t('detail.saveAsTemplate')}
            </Button>
          )}
          <Button variant="secondary" size="sm" onClick={() => onEdit(training)}>
            <Pencil className="w-3.5 h-3.5 mr-1" />
            {t('detail.edit')}
          </Button>
          <Button variant="danger" size="sm" onClick={() => setConfirmDelete(true)}>
            <Trash2 className="w-3.5 h-3.5 mr-1" />
            {t('detail.delete')}
          </Button>
        </div>
      </div>

      {/* The coach's private note about this entry. Gated on isCoachView, not on useAuth().isAdmin:
          the modal already carries the role as a prop, and that is its source of truth. The plan is
          shared with the athlete — this note is not, and never reaches the athlete's payload. */}
      {isCoachView && (
        <AdminPrivateNote target="training" targetId={training.id} onDirtyChange={reportNoteDirty} />
      )}

      <ConfirmModal
        isOpen={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        onConfirm={() => {
          setConfirmDelete(false)
          onDelete(training)
        }}
        title={t('detail.deleteConfirmTitle')}
        message={t('detail.deleteConfirmMessage')}
        variant="danger"
      />
    </Modal>
  )
}

// One material: an embedded YouTube/Instagram player, an inline image, a PDF/file card, or a link card.
function MaterialItem({ attachment }: { attachment: TrainingAttachment }) {
  const { t } = useTranslation('training')
  const { url, label, embedUrl, kind, mimeType, fileName, expiresAt } = attachment
  const decodedLabel = label ? decodeHtmlEntities(label) : null

  // A file attached to a training is kept for a year. Saying so next to the file is the whole
  // point of storing the date rather than computing it: a photo that vanishes unannounced reads
  // as a bug, and by then there is nothing left to download.
  const expiry = expiresAt ? (
    <p className="text-[10px] text-surface-500">
      {t('detail.materialExpires', { date: format(new Date(expiresAt), 'dd.MM.yyyy') })}
    </p>
  ) : null

  // LINK → embedded YouTube/Instagram player
  if (kind === 'LINK' && embedUrl) {
    const instagram = embedUrl.startsWith('https://www.instagram.com/')
    return (
      <figure className="space-y-1">
        {decodedLabel && <figcaption className="text-xs text-surface-400">{decodedLabel}</figcaption>}
        <div
          className={clsx('w-full', instagram ? 'max-w-[400px] mx-auto' : '')}
          style={instagram ? { height: 560 } : { aspectRatio: '16 / 9' }}
        >
          <iframe
            src={embedUrl}
            title={decodedLabel ?? url ?? 'video'}
            className="w-full h-full rounded-lg border border-surface-800"
            allowFullScreen
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            loading="lazy"
          />
        </div>
      </figure>
    )
  }

  // FILE image → inline preview. Loaded with the session rather than pointed at by src: since V80
  // the file has no public address, so an <img src> (which sends no token) would get a 401.
  if (kind === 'FILE' && isImageType(mimeType) && url) {
    return (
      <figure className="space-y-1">
        {decodedLabel && <figcaption className="text-xs text-surface-400">{decodedLabel}</figcaption>}
        <PrivateImage url={url} alt={decodedLabel ?? fileName ?? 'image'} className="max-w-sm" />
        {expiry}
      </figure>
    )
  }

  // FILE (pdf/other) → private download card
  if (kind === 'FILE' && url) {
    return (
      <figure className="space-y-1">
        {decodedLabel && <figcaption className="text-xs text-surface-400">{decodedLabel}</figcaption>}
        <PrivateFileCard url={url} fileName={fileName ?? null} />
        {expiry}
      </figure>
    )
  }

  // Plain LINK → clickable card (an external address; nothing private about it)
  const isFile = kind === 'FILE'
  const primary = decodedLabel ?? (isFile ? fileName : url) ?? ''
  const secondary = decodedLabel ? (isFile ? fileName : url) : (isFile ? null : null)
  const Icon = isFile ? FileText : ExternalLink

  return (
    <a
      href={url ?? '#'}
      target="_blank"
      rel="noopener noreferrer"
      className="flex items-center gap-2.5 p-2.5 rounded-lg border border-surface-700 bg-surface-800/60 hover:bg-surface-800 hover:border-surface-600 transition-colors"
    >
      <Icon className={clsx('w-4 h-4 shrink-0', isFile ? 'text-rose-300' : 'text-primary-400')} />
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium text-surface-100 truncate">{primary}</span>
        {secondary && <span className="block text-xs text-surface-500 truncate">{secondary}</span>}
      </span>
    </a>
  )
}
