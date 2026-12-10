import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate, useLocation } from 'react-router-dom'
import { format } from 'date-fns'
import { CalendarPlus, LogIn } from 'lucide-react'
import { Modal } from '../ui/Modal'
import { Button } from '../ui/Button'
import { DateInput } from '../ui/DateInput'
import { TimeScrollPicker } from '../ui/TimeScrollPicker'
import { SuccessCheckmark } from '../ui/SuccessCheckmark'
import { useAuth } from '../../context/AuthContext'
import { saveRedirectPath } from '../../utils/redirect'
import { trainingRequestApi, coursesApi } from '../../api/client'
import { getErrorMessage } from '../../utils/errors'
import { useDateLocale } from '../../utils/dateFnsLocale'
import { nowInWarsaw, parseCalendarDate, todayInWarsaw } from '../../utils/calendarDate'
import { minutesToTime, timeToMinutes } from '../../utils/timeOfDay'
import { useDirty } from '../../hooks/useDirty'
import { ModalCancelButton } from '../ui/ModalCancelButton'

/** Availability window the request is submitted in — constrains the date and times. */
export interface ProposeWindow {
  slotId: string
  date: string
  startTime: string // "HH:mm"
  endTime: string // "HH:mm"
}

interface ProposeTrainingModalProps {
  isOpen: boolean
  onClose: () => void
  /** Initial form date (yyyy-MM-dd); overridden by the window's date in window mode. */
  defaultDate: string
  /** Availability window mode: date locked, times constrained to the window bounds. */
  window?: ProposeWindow
}

/**
 * Start time to prefill the form within an availability window. For a window ongoing today
 * (start already passed) it suggests the nearest quarter-hour instead of the window start —
 * a prefill with a past time would end in an immediate validation error on submit.
 */
function initialWindowStart(win: ProposeWindow): string {
  const start = win.startTime.slice(0, 5)
  if (win.date !== todayInWarsaw()) return start
  const now = nowInWarsaw()
  const nowMin = Math.ceil((now.getHours() * 60 + now.getMinutes()) / 15) * 15
  if (nowMin <= timeToMinutes(start)) return start
  return nowMin < timeToMinutes(win.endTime) ? minutesToTime(nowMin) : start
}

/**
 * Training time request form (logged-in user).
 * Two modes: within an availability window (times constrained to the window) or free
 * (any future date). The admin gets an email and sees the request in the panel.
 */
export function ProposeTrainingModal({ isOpen, onClose, defaultDate, window: proposeWindow }: ProposeTrainingModalProps) {
  const { t, i18n } = useTranslation('calendar')
  const locale = useDateLocale()
  const { isAuthenticated } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const queryClient = useQueryClient()

  const windowStart = proposeWindow?.startTime.slice(0, 5)
  const windowEnd = proposeWindow?.endTime.slice(0, 5)

  const [form, setForm] = useState({
    date: proposeWindow?.date ?? defaultDate,
    startTime: proposeWindow ? initialWindowStart(proposeWindow) : '10:00',
    endTime: windowEnd ?? '11:00',
    participants: 1,
    courseId: '',
    comment: '',
  })
  const [showSuccess, setShowSuccess] = useState(false)
  const isDirty = useDirty(form) && !showSuccess

  const { data: courses = [] } = useQuery({
    queryKey: ['courses', i18n.language],
    queryFn: () => coursesApi.getAll(i18n.language),
    enabled: isOpen && isAuthenticated,
    staleTime: 5 * 60 * 1000,
  })

  const createMutation = useMutation({
    mutationFn: trainingRequestApi.create,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['trainingRequests'] })
      setShowSuccess(true)
    },
  })

  const timeError = form.endTime <= form.startTime ? t('propose.endAfterStart') : null
  const windowError = proposeWindow && windowStart && windowEnd && (form.startTime < windowStart || form.endTime > windowEnd)
    ? t('propose.outsideWindow', { from: windowStart, to: windowEnd })
    : null

  const handleLoginRedirect = () => {
    saveRedirectPath(location.pathname + location.search)
    navigate('/login')
  }

  const submitForm = () => {
    if (timeError || windowError || !form.date) return
    createMutation.mutate({
      requestedDate: form.date,
      startTime: form.startTime,
      endTime: form.endTime,
      participants: form.participants,
      comment: form.comment.trim() || undefined,
      courseId: form.courseId || undefined,
      windowSlotId: proposeWindow?.slotId,
    })
  }

  return (
    <>
      {showSuccess && <SuccessCheckmark onDone={() => { setShowSuccess(false); onClose() }} />}
      {/* The client may have typed a long comment (up to 1000 characters) — a misplaced tap outside
          the dialog used to throw it away. */}
      <Modal isOpen={isOpen} onClose={onClose} title={t('propose.title')} confirmClose={() => isDirty}>
        {!isAuthenticated ? (
          <div className="text-center py-6">
            <LogIn className="w-10 h-10 text-primary-500 mx-auto mb-3" />
            <p className="text-surface-300 mb-4">{t('propose.loginRequired')}</p>
            <Button variant="primary" onClick={handleLoginRedirect}>
              {t('propose.loginButton')}
            </Button>
          </div>
        ) : (
          <form onSubmit={(e) => { e.preventDefault(); submitForm() }} className="space-y-4">
            <p className="text-sm text-surface-400">{t('propose.intro')}</p>

            {proposeWindow ? (
              <div className="p-3 bg-teal-500/10 border border-teal-500/20 rounded-lg">
                <div className="flex items-center gap-2">
                  <CalendarPlus className="w-4 h-4 text-teal-400 shrink-0" />
                  <span className="text-sm text-teal-300 font-medium capitalize">
                    {format(parseCalendarDate(proposeWindow.date), 'EEEE, d MMMM yyyy', { locale })}
                  </span>
                </div>
                <p className="text-xs text-teal-200/80 mt-1">
                  {t('propose.windowInfo', { from: windowStart, to: windowEnd })}
                </p>
              </div>
            ) : (
              <div>
                <label htmlFor="propose-date" className="block text-sm text-surface-400 mb-1">{t('propose.date')}</label>
                <DateInput
                  id="propose-date"
                  value={form.date}
                  min={todayInWarsaw()}
                  onChange={(date) => setForm({ ...form, date })}
                  required
                  className="w-full bg-surface-800 border border-surface-700 rounded-lg px-4 py-2 text-surface-100"
                />
              </div>
            )}

            <div>
              <div className="grid grid-cols-2 gap-4">
                <TimeScrollPicker
                  label={t('propose.from')}
                  value={form.startTime}
                  onChange={(v) => setForm({ ...form, startTime: v })}
                />
                <TimeScrollPicker
                  label={t('propose.to')}
                  value={form.endTime}
                  onChange={(v) => setForm({ ...form, endTime: v })}
                />
              </div>
              {(timeError || windowError) && (
                <p className="text-sm text-rose-400/80 mt-1">{timeError ?? windowError}</p>
              )}
            </div>

            <div>
              <label htmlFor="propose-participants" className="block text-sm text-surface-400 mb-1">{t('propose.participants')}</label>
              <input
                id="propose-participants"
                type="number"
                min={1}
                max={20}
                value={form.participants}
                onChange={(e) => setForm({ ...form, participants: Math.max(1, parseInt(e.target.value) || 1) })}
                className="w-full bg-surface-800 border border-surface-700 rounded-lg px-4 py-2 text-surface-100"
              />
            </div>

            {courses.length > 0 && (
              <div>
                <label htmlFor="propose-course" className="block text-sm text-surface-400 mb-1">{t('propose.course')}</label>
                <select
                  id="propose-course"
                  value={form.courseId}
                  onChange={(e) => setForm({ ...form, courseId: e.target.value })}
                  className="w-full bg-surface-800 border border-surface-700 rounded-lg px-4 py-2 text-surface-100"
                >
                  <option value="">{t('propose.noCourse')}</option>
                  {courses.map((course) => (
                    <option key={course.id} value={course.id}>{course.title}</option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label htmlFor="propose-comment" className="block text-sm text-surface-400 mb-1">{t('propose.comment')}</label>
              <textarea
                id="propose-comment"
                value={form.comment}
                onChange={(e) => setForm({ ...form, comment: e.target.value })}
                placeholder={t('propose.commentPlaceholder')}
                maxLength={1000}
                rows={3}
                className="w-full bg-surface-800 border border-surface-700 rounded-lg px-4 py-2 text-surface-100 resize-none"
              />
            </div>

            <div className="flex gap-3 pt-2">
              <Button type="submit" loading={createMutation.isPending} className="flex-1">
                {t('propose.submit')}
              </Button>
              <ModalCancelButton onClose={onClose}>{t('propose.cancel')}</ModalCancelButton>
            </div>

            {createMutation.isError && (
              <p className="text-sm text-rose-400/80">{getErrorMessage(createMutation.error)}</p>
            )}
          </form>
        )}
      </Modal>
    </>
  )
}
