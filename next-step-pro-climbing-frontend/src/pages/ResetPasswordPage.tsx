import { useState, type FormEvent } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { KeyRound } from 'lucide-react'
import { resetPassword } from '../api/auth'
import { validatePassword } from '../utils/validation'
import { PasswordStrengthMeter } from '../components/ui/PasswordStrengthMeter'
import { getErrorMessage } from '../utils/errors'
import { tokenFromLink } from '../utils/mailedLink'
import { Button } from '../components/ui/Button'

export function ResetPasswordPage() {
  const { t } = useTranslation('auth')
  const token = tokenFromLink(useLocation())
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)
  const [loading, setLoading] = useState(false)

  if (!token) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] px-4">
        <div className="bg-surface-900 rounded-xl p-8 max-w-md w-full border border-surface-800 text-center">
          <h2 className="text-xl font-bold text-surface-100 mb-2">{t('resetPassword.invalidLink')}</h2>
          <p className="text-surface-400 mb-6">{t('resetPassword.noToken')}</p>
          <Link to="/forgot-password" className="text-primary-400 hover:text-primary-300 font-medium">
            {t('resetPassword.requestNewLink')}
          </Link>
        </div>
      </div>
    )
  }

  const validate = (): string | null => {
    return validatePassword(password, confirmPassword)
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)

    const validationError = validate()
    if (validationError) {
      setError(validationError)
      return
    }

    setLoading(true)
    try {
      await resetPassword(token, password)
      setSuccess(true)
    } catch (err) {
      setError(getErrorMessage(err))
    } finally {
      setLoading(false)
    }
  }

  if (success) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] px-4">
        <div className="bg-surface-900 rounded-xl p-8 max-w-md w-full border border-surface-800 text-center">
          <div className="w-12 h-12 bg-green-500/20 rounded-full flex items-center justify-center mx-auto mb-4">
            <svg className="w-6 h-6 text-green-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
            </svg>
          </div>
          <h2 className="text-xl font-bold text-surface-100 mb-2">{t('resetPassword.successTitle')}</h2>
          <p className="text-surface-400 mb-6">{t('resetPassword.successMessage')}</p>
          <Link to="/login" className="text-primary-400 hover:text-primary-300 font-medium">
            {t('resetPassword.login')}
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-col items-center justify-center min-h-[60vh] px-4">
      <div className="bg-surface-900 rounded-xl p-8 max-w-md w-full border border-surface-800">
        <div className="text-center mb-6">
          <KeyRound className="w-10 h-10 text-primary-500 mx-auto mb-3" />
          <h1 className="text-2xl font-bold text-surface-100">{t('resetPassword.title')}</h1>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="password" className="block text-sm font-medium text-surface-300 mb-1">
              {t('resetPassword.newPassword')}
            </label>
            <input
              id="password"
              type="password"
              autoComplete="new-password"
              required
              minLength={10}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-3 py-2 bg-surface-800 border border-surface-700 rounded-lg text-surface-100 placeholder-surface-500 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent"
            />
            <PasswordStrengthMeter password={password} />
            <p className="text-xs text-surface-500 mt-1">
              {t('resetPassword.passwordHint')}
            </p>
          </div>

          <div>
            <label htmlFor="confirmPassword" className="block text-sm font-medium text-surface-300 mb-1">
              {t('resetPassword.confirmPassword')}
            </label>
            <input
              id="confirmPassword"
              type="password"
              autoComplete="new-password"
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full px-3 py-2 bg-surface-800 border border-surface-700 rounded-lg text-surface-100 placeholder-surface-500 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent"
            />
          </div>

          {error && (
            <p className="text-sm text-rose-400/80">{error}</p>
          )}

          <Button type="submit" variant="primary" className="w-full" loading={loading}>
            {t('resetPassword.submit')}
          </Button>
        </form>
      </div>
    </div>
  )
}
