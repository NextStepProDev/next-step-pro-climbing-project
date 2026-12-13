import { useEffect, useLayoutEffect, useRef, useState, type ChangeEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Send, MessageSquare, Paperclip, X, Pencil } from 'lucide-react'
import { format } from 'date-fns'
import clsx from 'clsx'
import { LoadingSpinner } from '../ui/LoadingSpinner'
import { PrivateImage, PrivateFileCard } from './PrivateFile'
import { isImageType } from '../../utils/mediaTypes'
import { decodeHtmlEntities } from '../../utils/htmlEntities'
import { renderRichText } from '../../utils/renderRichText'
import { continueList, normalizeBulletMarker, type TextEdit } from '../../utils/richTextInput'
import { getErrorMessage } from '../../utils/errors'
import { scrollCaretIntoView } from '../../utils/caretScroll'
import { isSendShortcut } from '../../utils/sendShortcut'
import { SendShortcutHint } from '../ui/SendShortcutHint'
import { useDraft, useInitialDraft } from '../../hooks/useDraft'
import {
  ATTACHMENT_INPUT_TYPES,
  isImageInput,
  toUploadableImage,
  validateImageFile,
} from '../../utils/imageUtils'
import type { TrainingCalendarAdapter } from './trainingCalendarAdapter'
import type { CommentTarget, TrainingCommentFile, TrainingCommentItem } from '../../types'

/** Mirrors TrainingCommentFile.MAX_PER_COMMENT on the backend. */
const MAX_FILES = 3
/** Mirrors TrainingComment.MAX_BODY_LENGTH, which CreateTrainingCommentRequest enforces with @Size. */
const MAX_BODY = 1000
/** Rows the composer grows to before it starts scrolling — enough to see a short list whole. */
const MAX_ROWS = 6

/** Grows the box with the text: a one-row field building a five-item list is a peephole. */
/**
 * What is left in the composer once `sent` went out: nothing if it still holds exactly that, the
 * part typed after it if it grew, and everything if it was rewritten — never a guess that deletes.
 */
function remainderAfterSent(current: string, sent: string): string {
  const trimmed = current.trimStart()
  if (current.trim() === sent) return ''
  if (sent !== '' && trimmed.startsWith(sent)) return trimmed.slice(sent.length).trimStart()
  return current
}

function rowsFor(text: string, min: number): number {
  return Math.min(MAX_ROWS, Math.max(min, text.split('\n').length))
}

type ApplyEdit = (edit: TextEdit, setValue: (value: string) => void) => void

/**
 * Puts the caret where a rule this component computed says it belongs.
 *
 * ⚠️ Restored in a LAYOUT EFFECT, never in requestAnimationFrame. rAF fires a frame later, so every
 * keystroke landing in that window has its caret yanked back afterwards — typing "**Uwaga:**"
 * straight after Enter came out as "*Uwaga:** tekst*", with the characters genuinely reordered in
 * the message that got sent. A layout effect runs synchronously after React commits the new value
 * and before the browser can deliver the next input event, so that window does not exist.
 * `value` rides along so a stale restore cannot fire against text that has already moved on.
 *
 * A hook rather than the helper it replaced: this thread has TWO fields that need the rule (the
 * composer and the edit bubble), and the old helper took the element and hoped.
 * {@link RichTextEditor} carries the same warning for the same reason.
 */
function useCaretRestore() {
  const ref = useRef<HTMLTextAreaElement>(null)
  const pending = useRef<{ caret: number; value: string } | null>(null)

  useLayoutEffect(() => {
    const target = pending.current
    if (!target) return
    pending.current = null
    const ta = ref.current
    if (!ta || ta.value !== target.value) return
    ta.focus()
    ta.setSelectionRange(target.caret, target.caret)
    scrollCaretIntoView(ta)
  })

  const applyEdit: ApplyEdit = (edit, setValue) => {
    pending.current = { caret: edit.caret, value: edit.value }
    setValue(edit.value)
  }

  return { ref, applyEdit }
}

/**
 * Carries a list on to the next item, on whichever Enter breaks the line (plain or Shift).
 *
 * Enter is a new line here as in every message field, and Ctrl/⌘+Enter sends (utils/sendShortcut).
 * Enter used to send in this thread while the chat broke the line on it. No toolbar here: the
 * bubble is too narrow for one, so the markers are typed and ⌘B/⌘I stay in the big forms.
 */
function carryListOnEnter(
  e: React.KeyboardEvent<HTMLTextAreaElement>,
  setValue: (value: string) => void,
  applyEdit: ApplyEdit,
) {
  const ta = e.currentTarget
  const edit = continueList(ta.value, ta.selectionStart, ta.selectionEnd, MAX_BODY)
  if (!edit) return
  e.preventDefault()
  applyEdit(edit, setValue)
}

/** Turns a just-typed `- ` / `* ` at a line start into the bullet the renderer draws. */
function handleMarkdownChange(
  e: ChangeEvent<HTMLTextAreaElement>,
  setValue: (value: string) => void,
  applyEdit: ApplyEdit,
) {
  const edit = normalizeBulletMarker(e.target.value, e.target.selectionStart)
  if (edit) {
    applyEdit(edit, setValue)
    return
  }
  setValue(e.target.value)
}

interface CommentThreadProps {
  /**
   * Which conversation to show — a plan entry or a session booked in the public calendar. The
   * component treats both identically on purpose: whether the pair can talk must not depend on
   * which tool the coach happened to create the session with, and that difference is invisible
   * from the athlete's side anyway.
   */
  target: CommentTarget
  api: TrainingCalendarAdapter
  // Invalidated after posting so unread badges on the other side stay honest
  onPosted?: () => void
  /**
   * Reports whether anything here would be lost by closing: a typed message, a staged file, or a
   * correction still open. Called during render (never from an effect) for the reason spelled out
   * in useChildDirty — the host reads it inside a click handler, and an effect arrives a render
   * too late.
   */
  onDirtyChange?: (dirty: boolean) => void
}

// Chat-like athlete <-> coach thread of a single plan entry or booked session.
export function CommentThread({ target, api, onPosted, onDirtyChange }: CommentThreadProps) {
  const { t } = useTranslation('training')
  const queryClient = useQueryClient()
  // A half-written message survives what the modal's guard cannot see — iOS dropping the tab while
  // you check something in another app is the common one — and comes back by itself, as in any
  // messenger: there is no saved version it could overwrite, so there is nothing to ask.
  // Text only; staged photos are Files and cannot be stored. Mounted once per thread (keyed).
  const draftScope = `comment:${target.kind}:${target.id}`
  const [draft, setDraft] = useState(useInitialDraft<string>(draftScope) ?? '')
  useDraft({ scope: draftScope, value: draft, dirty: draft.trim().length > 0, offer: false })
  const [staged, setStaged] = useState<File[]>([])
  const [pickError, setPickError] = useState<string | null>(null)
  const [picking, setPicking] = useState(false)
  // Which message is open for correction, and its working text. Both live HERE rather than inside
  // the bubble: the thread polls every 15 s, and state owned by the parent cannot be lost to a
  // re-render of the list — it also makes "at most one message is being edited" true by construction.
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editDraft, setEditDraft] = useState('')
  const fileInput = useRef<HTMLInputElement>(null)
  const attachButton = useRef<HTMLButtonElement>(null)
  // Set by a staged file's remove button, which unmounts with its row and would drop keyboard
  // focus on <body>; the attach button takes it back once the row is gone.
  const refocusAttach = useRef(false)
  const listRef = useRef<HTMLDivElement>(null)
  // Whether the next change to the list should land on the newest message. True on open (a chat
  // reads from the bottom), true after my own send (otherwise the new bubble lands below the fold
  // and looks unsent), and otherwise it follows the reader: the thread polls every 15 s, and someone
  // scrolled up to an older message must not be yanked down by the other side's reply.
  const stickToBottom = useRef(true)
  // Destructured at the call site: reaching for `composer.ref` inside the JSX reads as accessing
  // a ref during render, which the react-hooks lint rule refuses (rightly — it cannot tell that
  // this is the ref OBJECT and not its `.current`).
  const { ref: composerRef, applyEdit: applyComposerEdit } = useCaretRestore()

  // Target kind is part of the key: a plan entry and a booked session are different conversations,
  // and their ids come from different tables — an id alone could collide across the two.
  const queryKey = ['trainingCalendar', 'comments', target.kind, target.id]

  const { data: comments, isLoading } = useQuery({
    queryKey,
    queryFn: () => api.getComments(target),
    // Poll while the modal is open so the conversation feels live
    refetchInterval: 15_000,
  })

  const invalidate = () => queryClient.invalidateQueries({ queryKey })

  // Layout effect, not a plain one: the jump happens before paint, so the thread never flashes at
  // the top first.
  useLayoutEffect(() => {
    const list = listRef.current
    if (list && stickToBottom.current) list.scrollTop = list.scrollHeight
  }, [comments])

  const trackScroll = () => {
    const list = listRef.current
    if (!list) return
    stickToBottom.current = list.scrollHeight - list.scrollTop - list.clientHeight < 24
  }

  useEffect(() => {
    if (!refocusAttach.current) return
    refocusAttach.current = false
    attachButton.current?.focus()
  }, [staged])

  const postMutation = useMutation({
    // JSON when it is only words, multipart when anything is attached. The choice lives in the
    // adapter so this component never learns which role it is rendering for.
    mutationFn: ({ body, files }: { body: string; files: File[] }) =>
      files.length > 0
        ? api.addCommentWithFiles(target, body || null, files)
        : api.addComment(target, body),
    // ⚠️ Clears only what was SENT. The composer stays editable while the request is in flight, so
    // blanking it on success threw away whatever was typed (or attached) after pressing Send — a
    // second thought lost without a trace. Whatever was added in the meantime stays.
    onSuccess: (_result, sent) => {
      stickToBottom.current = true
      setDraft((current) => remainderAfterSent(current, sent.body))
      setStaged((current) => current.filter((file) => !sent.files.includes(file)))
      invalidate()
      onPosted?.()
    },
  })

  const deleteMutation = useMutation({
    mutationFn: (fileId: string) => api.deleteCommentFile(fileId),
    onSuccess: invalidate,
  })

  const editMutation = useMutation({
    mutationFn: ({ commentId, body }: { commentId: string; body: string }) =>
      api.editComment(commentId, body),
    onSuccess: () => {
      setEditingId(null)
      setEditDraft('')
      invalidate()
    },
  })

  const startEdit = (comment: TrainingCommentItem) => {
    editMutation.reset()
    setEditingId(comment.id)
    // The backend escapes on write, so the stored text carries entities. Seeding the field with the
    // raw body would show "&quot;" and escape it a second time on save.
    setEditDraft(decodeHtmlEntities(comment.body ?? ''))
  }

  const cancelEdit = () => {
    setEditingId(null)
    setEditDraft('')
  }

  const saveEdit = (commentId: string) => {
    const body = editDraft.trim()
    // An edit corrects the text; it may never empty it. Clearing a message is not this button's job.
    if (!body || editMutation.isPending) return
    editMutation.mutate({ commentId, body })
  }

  const pickFiles = async (e: ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.target.files ?? [])
    // Reset at once, so picking the same file twice in a row still fires a change event.
    e.target.value = ''
    if (picked.length === 0) return

    if (staged.length + picked.length > MAX_FILES) {
      setPickError(t('comments.fileTooMany', { max: MAX_FILES }))
      return
    }

    setPickError(null)
    setPicking(true)
    try {
      const prepared: File[] = []
      for (const file of picked) {
        const invalid = validateImageFile(file, ATTACHMENT_INPUT_TYPES)
        if (invalid) {
          setPickError(invalid)
          return
        }
        // Shrunk and re-encoded here rather than server-side: it saves the upload, it is what
        // turns an iPhone HEIC into something the backend can read, and the canvas pass is also
        // what drops EXIF — so the location never leaves the device in the first place.
        prepared.push(isImageInput(file) ? await toUploadableImage(file) : file)
      }
      setStaged(current => [...current, ...prepared])
    } catch (err) {
      setPickError(getErrorMessage(err))
    } finally {
      setPicking(false)
    }
  }

  const send = () => {
    const body = draft.trim()
    if ((!body && staged.length === 0) || postMutation.isPending || picking) return
    postMutation.mutate({ body, files: staged })
  }

  // Reported during render on purpose — see the prop's doc and useChildDirty.
  onDirtyChange?.(draft.trim().length > 0 || staged.length > 0 || editingId !== null)

  return (
    <div>
      <h4 className="flex items-center gap-2 text-sm font-semibold text-surface-300 mb-2">
        <MessageSquare className="w-4 h-4" />
        {t('comments.title')}
      </h4>

      {isLoading ? (
        <div className="py-4 flex justify-center"><LoadingSpinner /></div>
      ) : !comments || comments.length === 0 ? (
        <p className="text-sm text-surface-500 py-2">{t('comments.empty')}</p>
      ) : (
        <div ref={listRef} onScroll={trackScroll} className="space-y-2 max-h-64 overflow-y-auto pr-1">
          {comments.map((comment) => (
            <CommentBubble
              key={comment.id}
              comment={comment}
              coachLabel={t('comments.coach')}
              onDeleteFile={(fileId) => deleteMutation.mutate(fileId)}
              edit={{
                editing: editingId === comment.id,
                draft: editDraft,
                saving: editMutation.isPending,
                onStart: () => startEdit(comment),
                onChange: setEditDraft,
                onCancel: cancelEdit,
                onSave: () => saveEdit(comment.id),
              }}
            />
          ))}
        </div>
      )}

      {postMutation.isError && (
        <p className="text-xs text-rose-400/80 mt-2">{getErrorMessage(postMutation.error)}</p>
      )}
      {deleteMutation.isError && (
        <p className="text-xs text-rose-400/80 mt-2">{getErrorMessage(deleteMutation.error)}</p>
      )}
      {editMutation.isError && (
        <p className="text-xs text-rose-400/80 mt-2">{getErrorMessage(editMutation.error)}</p>
      )}
      {pickError && (
        <p className="text-xs text-rose-400/80 mt-2" role="alert">{pickError}</p>
      )}

      {staged.length > 0 && (
        <ul className="flex flex-wrap gap-2 mt-3">
          {staged.map((file, index) => (
            <li
              key={`${file.name}-${index}`}
              className="flex items-center gap-2 pl-2 pr-1 py-1 rounded-md border border-surface-700 bg-surface-800 text-xs text-surface-200"
            >
              <span className="max-w-[10rem] truncate">{file.name}</span>
              <button
                type="button"
                onClick={() => {
                  refocusAttach.current = true
                  setStaged(current => current.filter((_, i) => i !== index))
                }}
                aria-label={t('comments.fileRemove')}
                className="p-0.5 rounded hover:bg-surface-700 text-surface-400"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="flex gap-2 mt-3">
        <input
          ref={fileInput}
          type="file"
          multiple
          accept="image/*,.heic,.heif,application/pdf"
          onChange={pickFiles}
          className="hidden"
        />
        <button
          ref={attachButton}
          type="button"
          onClick={() => fileInput.current?.click()}
          disabled={staged.length >= MAX_FILES || picking}
          aria-label={t('comments.fileAdd')}
          title={t('comments.fileAdd')}
          className="px-3 rounded-lg border border-surface-700 bg-surface-800 text-surface-300 hover:bg-surface-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
        >
          <Paperclip className="w-4 h-4" />
        </button>
        <textarea
          ref={composerRef}
          value={draft}
          onChange={(e) => handleMarkdownChange(e, setDraft, applyComposerEdit)}
          onKeyDown={(e) => {
            if (isSendShortcut(e)) {
              e.preventDefault()
              send()
            } else if (e.key === 'Enter') {
              carryListOnEnter(e, setDraft, applyComposerEdit)
            }
          }}
          placeholder={t('comments.placeholder')}
          rows={rowsFor(draft, 1)}
          maxLength={MAX_BODY}
          className="flex-1 bg-surface-800 border border-surface-700 rounded-lg px-3 py-2 text-sm text-surface-100 resize-none"
        />
        <button
          onClick={send}
          disabled={(!draft.trim() && staged.length === 0) || postMutation.isPending || picking}
          aria-label={t('comments.send')}
          className="px-3 rounded-lg bg-primary-600 hover:bg-primary-500 disabled:opacity-40 disabled:cursor-not-allowed text-white transition enabled:active:scale-90"
        >
          <Send className="w-4 h-4" />
        </button>
      </div>

      <p className="text-[11px] text-surface-500 mt-1.5">{t('comments.fileHint', { max: MAX_FILES })}</p>
      <SendShortcutHint compact className="mt-0.5" />
    </div>
  )
}

interface BubbleEdit {
  editing: boolean
  draft: string
  saving: boolean
  onStart: () => void
  onChange: (value: string) => void
  onCancel: () => void
  onSave: () => void
}

function CommentBubble({
  comment,
  coachLabel,
  onDeleteFile,
  edit,
}: {
  comment: TrainingCommentItem
  coachLabel: string
  onDeleteFile: (fileId: string) => void
  edit: BubbleEdit
}) {
  const { t } = useTranslation('training')
  const { ref: editorRef, applyEdit: applyEditorEdit } = useCaretRestore()
  const pencil = useRef<HTMLButtonElement>(null)
  const wasEditing = useRef(false)
  // Cancel and Save unmount with the editor, which drops keyboard focus on <body>; the pencil takes
  // it back. Only when focus was actually lost: opening another message's editor moves focus there,
  // and closing this one must not pull it back.
  useEffect(() => {
    if (wasEditing.current && !edit.editing
      && (document.activeElement === null || document.activeElement === document.body)) {
      pencil.current?.focus()
    }
    wasEditing.current = edit.editing
  }, [edit.editing])
  // Only the author, and only where there are words to correct: a message that is nothing but a
  // photo would have to grow a caption, which is a new message rather than a correction.
  const canEdit = comment.mine && comment.body !== null

  return (
    <div className={clsx('flex', comment.mine ? 'justify-end' : 'justify-start')}>
      <div
        className={clsx(
          'max-w-[85%] rounded-xl px-3 py-2',
          comment.mine
            ? 'bg-primary-600/30 border border-primary-500/30'
            : 'bg-surface-800 border border-surface-700',
        )}
      >
        {!comment.mine && (
          <div className="text-[11px] font-medium text-surface-400 mb-0.5">
            {comment.authorIsAdmin ? coachLabel : comment.authorName}
          </div>
        )}
        {/* Backend HTML-escapes on write, so decode before the renderer escapes again. Null when
            the message is only files. A div, not a p — lists and headings are block elements. */}
        {edit.editing ? (
          <div className="space-y-1.5">
            <textarea
              ref={editorRef}
              value={edit.draft}
              onChange={(e) => handleMarkdownChange(e, edit.onChange, applyEditorEdit)}
              onKeyDown={(e) => {
                if (isSendShortcut(e)) {
                  e.preventDefault()
                  edit.onSave()
                } else if (e.key === 'Enter') {
                  carryListOnEnter(e, edit.onChange, applyEditorEdit)
                } else if (e.key === 'Escape') {
                  e.preventDefault()
                  // stopPropagation, not just preventDefault: Modal listens for Escape on the
                  // document, so without this one keypress both cancels the edit AND slams the
                  // whole training modal shut — backing out of a correction would close the thread.
                  e.stopPropagation()
                  edit.onCancel()
                }
              }}
              rows={rowsFor(edit.draft, 2)}
              maxLength={MAX_BODY}
              autoFocus
              aria-label={t('comments.edit')}
              className="w-full bg-surface-900 border border-surface-700 rounded-lg px-2 py-1.5 text-sm text-surface-100 resize-none"
            />
            <div className="flex justify-end gap-2 text-[11px]">
              <button
                type="button"
                onClick={edit.onCancel}
                className="px-2 py-0.5 rounded text-surface-400 hover:text-surface-200"
              >
                {t('comments.editCancel')}
              </button>
              <button
                type="button"
                onClick={edit.onSave}
                disabled={!edit.draft.trim() || edit.saving}
                className="px-2 py-0.5 rounded bg-primary-600 hover:bg-primary-500 disabled:opacity-40 disabled:cursor-not-allowed text-white transition enabled:active:scale-90"
              >
                {t('comments.editSave')}
              </button>
            </div>
          </div>
        ) : (
          comment.body && (
            <div
              className="text-sm text-surface-100 break-words whitespace-pre-wrap"
              dangerouslySetInnerHTML={{ __html: renderRichText(decodeHtmlEntities(comment.body)) }}
            />
          )
        )}
        {comment.files.length > 0 && (
          <div className={clsx('space-y-1.5', comment.body && 'mt-2')}>
            {comment.files.map((file) => (
              <CommentAttachment key={file.id} file={file} onDelete={() => onDeleteFile(file.id)} />
            ))}
          </div>
        )}
        <div className="flex items-center justify-end gap-1.5 text-[10px] text-surface-500 mt-0.5">
          {canEdit && !edit.editing && (
            <button
              ref={pencil}
              type="button"
              onClick={edit.onStart}
              aria-label={t('comments.edit')}
              title={t('comments.edit')}
              // Always visible rather than revealed on hover: on a touch screen a hover-only
              // affordance is one that never appears.
              className="p-0.5 -m-0.5 rounded text-surface-500 hover:text-surface-300 transition-colors"
            >
              <Pencil className="w-3 h-3" />
            </button>
          )}
          {/* The thread is the only record of what was agreed, so a rewrite has to say so. */}
          {comment.editedAt && <span>{t('comments.edited')}</span>}
          <span>{format(new Date(comment.createdAt), 'dd.MM HH:mm')}</span>
        </div>
      </div>
    </div>
  )
}

function CommentAttachment({ file, onDelete }: { file: TrainingCommentFile; onDelete: () => void }) {
  const { t } = useTranslation('training')

  const expiry = (
    <p className="text-[10px] text-surface-500">
      {t('comments.fileExpires', { date: format(new Date(file.expiresAt), 'dd.MM.yyyy') })}
    </p>
  )

  const remove = file.canDelete ? (
    <button
      type="button"
      onClick={onDelete}
      className="text-[11px] text-rose-300/80 hover:text-rose-200 underline underline-offset-2"
    >
      {t('comments.fileDelete')}
    </button>
  ) : null

  if (isImageType(file.mimeType)) {
    return (
      <div className="space-y-1">
        <PrivateImage
          url={file.url}
          alt={file.fileName ?? t('comments.fileAlt')}
          width={file.width}
          height={file.height}
          lightboxExtra={
            <div className="flex items-center justify-between gap-3">
              {expiry}
              {remove}
            </div>
          }
        />
        {expiry}
      </div>
    )
  }

  return (
    <div className="space-y-1">
      <PrivateFileCard url={file.url} fileName={file.fileName === null ? null : decodeHtmlEntities(file.fileName)} sizeBytes={file.sizeBytes} />
      <div className="flex items-center justify-between gap-3">
        {expiry}
        {remove}
      </div>
    </div>
  )
}
