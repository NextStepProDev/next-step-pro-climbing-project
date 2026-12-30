import { useEffect, useId, useState } from 'react'
import { createPortal } from 'react-dom'
import { useFocusTrap } from '../../utils/useFocusTrap'
import { useTranslation } from 'react-i18next'
import { UserCircle } from 'lucide-react'
import { useMutation } from '@tanstack/react-query'
import { authApi } from '../../api/client'
import { useAuth } from '../../context/AuthContext'
import { getErrorMessage } from '../../utils/errors'
import { validatePhone, validateName } from '../../utils/validation'
import { Button } from './Button'
import { useBodyScrollLock } from './scrollLock'

interface Props {
  onCompleted: () => void
  onClose: () => void
}

export function CompleteProfileModal({ onCompleted, onClose }: Props) {
  const trapRef = useFocusTrap(true)
  const titleId = useId()
  useBodyScrollLock(true)
  const { t } = useTranslation('settings')
  const { user, refreshUser } = useAuth()

  const [firstName, setFirstName] = useState(user?.firstName ?? '')
  const [lastName, setLastName] = useState(user?.lastName ?? '')
  const [phone, setPhone] = useState(user?.phone ?? '')
  const [firstNameError, setFirstNameError] = useState<string | null>(null)
  const [lastNameError, setLastNameError] = useState<string | null>(null)
  const [phoneError, setPhoneError] = useState<string | null>(null)

  const mutation = useMutation({
    mutationFn: () =>
      authApi.updateProfile(firstName.trim(), lastName.trim(), phone.trim()),
    onSuccess: async () => {
      await refreshUser()
      onCompleted()
    },
  })

  // The entry's own modal below ignores Escape while this dialog is on top of it (see Modal).
  useEffect(() => {
    const onEscape = (e: KeyboardEvent) => { if (e.key === 'Escape' && !mutation.isPending) onClose() }
    document.addEventListener('keydown', onEscape)
    return () => document.removeEventListener('keydown', onEscape)
  }, [onClose, mutation.isPending])

  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div ref={trapRef} role="dialog" aria-modal="true" aria-labelledby={titleId} className="relative bg-surface-900 border border-surface-700 rounded-xl p-6 max-w-sm w-full shadow-2xl">
        <div className="flex items-center justify-center w-12 h-12 bg-primary-500/15 rounded-full mx-auto mb-4">
          <UserCircle className="w-6 h-6 text-primary-400" />
        </div>

        <h2 id={titleId} className="text-lg font-semibold text-surface-100 text-center mb-2">
          {t('completeProfile.title')}
        </h2>
        <p className="text-sm text-surface-400 text-center mb-6 leading-relaxed">
          {t('completeProfile.description')}
        </p>

        <div className="space-y-3">
          <div>
            <label htmlFor="complete-profile-first-name" className="block text-sm text-surface-400 mb-1">{t('profile.firstName')}</label>
            <input
              id="complete-profile-first-name"
              type="text"
              autoComplete="given-name"
              value={firstName}
              onChange={(e) => { setFirstName(e.target.value); setFirstNameError(null) }}
              placeholder={t('profile.firstNamePlaceholder')}
              className="w-full bg-surface-800 border border-surface-700 rounded-lg px-3 py-2 text-surface-100 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 placeholder:text-surface-500"
            />
            {firstNameError && <p className="text-xs text-rose-400/80 mt-1">{firstNameError}</p>}
          </div>
          <div>
            <label htmlFor="complete-profile-last-name" className="block text-sm text-surface-400 mb-1">{t('profile.lastName')}</label>
            <input
              id="complete-profile-last-name"
              type="text"
              autoComplete="family-name"
              value={lastName}
              onChange={(e) => { setLastName(e.target.value); setLastNameError(null) }}
              placeholder={t('profile.lastNamePlaceholder')}
              className="w-full bg-surface-800 border border-surface-700 rounded-lg px-3 py-2 text-surface-100 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 placeholder:text-surface-500"
            />
            {lastNameError && <p className="text-xs text-rose-400/80 mt-1">{lastNameError}</p>}
          </div>
          <div>
            <label htmlFor="complete-profile-phone" className="block text-sm text-surface-400 mb-1">{t('profile.phone')}</label>
            <input
              id="complete-profile-phone"
              type="tel"
              autoComplete="tel"
              value={phone}
              onChange={(e) => { setPhone(e.target.value); setPhoneError(null) }}
              placeholder={t('profile.phonePlaceholder')}
              className="w-full bg-surface-800 border border-surface-700 rounded-lg px-3 py-2 text-surface-100 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 placeholder:text-surface-500"
            />
            {phoneError && <p className="text-xs text-rose-400/80 mt-1">{phoneError}</p>}
          </div>
        </div>

        {mutation.isError && (
          <p className="text-sm text-rose-400 mt-3">{getErrorMessage(mutation.error)}</p>
        )}

        <div className="flex flex-col gap-2 mt-5">
          <Button
            variant="primary"
            className="w-full"
            loading={mutation.isPending}
            // Never disabled for invalid input: the click is what shows WHY. A button greyed out
            // until the form was valid kept the field messages below unreachable — somebody who
            // typed a short phone number saw a dead button and no reason.
            onClick={() => {
              const fnErr = validateName(firstName)
              if (fnErr) { setFirstNameError(fnErr); return }
              const lnErr = validateName(lastName)
              if (lnErr) { setLastNameError(lnErr); return }
              const phoneErr = validatePhone(phone)
              if (phoneErr) { setPhoneError(phoneErr); return }
              mutation.mutate()
            }}
          >
            {t('completeProfile.submit')}
          </Button>
          <button
            onClick={onClose}
            disabled={mutation.isPending}
            className="w-full py-2 text-sm text-surface-400 hover:text-surface-200 transition-colors disabled:opacity-50"
          >
            {t('completeProfile.cancel')}
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}
