import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation, Trans } from 'react-i18next'
import { registerUser } from '../api/auth'
import { validatePassword, validatePhone, validateName } from '../utils/validation'
import { getErrorMessage } from '../utils/errors'
import { rememberRegistration } from '../utils/mailedLink'
import { Button } from '../components/ui/Button'
import { GoogleSignIn } from '../components/ui/GoogleSignIn'
import { SuccessCheckmark } from '../components/ui/SuccessCheckmark'
import { PasswordStrengthMeter } from '../components/ui/PasswordStrengthMeter'
import { useThemeLogo } from '../hooks/useThemeLogo'

export function RegisterPage() {
  const { t, i18n } = useTranslation('auth')
  const logo = useThemeLogo()
  const [form, setForm] = useState({
    email: '',
    password: '',
    confirmPassword: '',
    firstName: '',
    lastName: '',
    phone: '',
  })
  const [newsletterSubscribed, setNewsletterSubscribed] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [firstNameError, setFirstNameError] = useState<string | null>(null)
  const [lastNameError, setLastNameError] = useState<string | null>(null)
  const [phoneError, setPhoneError] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)
  const [showCheckmark, setShowCheckmark] = useState(false)
  const [loading, setLoading] = useState(false)

  const updateField = (field: string, value: string) => {
    setForm((prev) => ({ ...prev, [field]: value }))
  }

  const validate = (): string | null => {
    const fnErr = validateName(form.firstName)
    if (fnErr) { setFirstNameError(fnErr); return fnErr }
    setFirstNameError(null)
    const lnErr = validateName(form.lastName)
    if (lnErr) { setLastNameError(lnErr); return lnErr }
    setLastNameError(null)
    const phoneErr = validatePhone(form.phone)
    if (phoneErr) { setPhoneError(phoneErr); return phoneErr }
    setPhoneError(null)
    return validatePassword(form.password, form.confirmPassword)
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
      await registerUser({
        email: form.email,
        password: form.password,
        firstName: form.firstName,
        lastName: form.lastName,
        phone: form.phone,
        newsletterSubscribed,
        preferredLanguage: i18n.language,
      })
      rememberRegistration()
      setShowCheckmark(true)
    } catch (err) {
      setError(getErrorMessage(err))
      setLoading(false)
    }
  }

  if (showCheckmark) {
    return <SuccessCheckmark onDone={() => { setShowCheckmark(false); setSuccess(true) }} />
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
          <h2 className="text-xl font-bold text-surface-100 mb-2">{t('register.successTitle')}</h2>
          <p className="text-surface-400 mb-2">
            {t('register.successMessage')}
          </p>
          <p className="text-sm text-surface-500 mb-6">
            {t('register.successHint')}
          </p>
          <Link
            to="/login"
            className="text-primary-400 hover:text-primary-300 font-medium"
          >
            {t('register.goToLogin')}
          </Link>
          <p className="mt-4 text-sm text-surface-400">
            <Link to="/resend-verification" className="text-surface-400 hover:text-primary-400">
              {t('register.noMail')}
            </Link>
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-col items-center justify-center min-h-[60vh] px-4 py-8">
      <div className="bg-surface-900 rounded-xl p-8 max-w-md w-full border border-surface-800">
        <div className="text-center mb-6">
          <img src={logo} alt="Next Step Pro Climbing" className="h-16 mx-auto mb-4" />
          <h1 className="text-2xl font-bold text-surface-100">{t('register.title')}</h1>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor="firstName" className="block text-sm font-medium text-surface-300 mb-1">
                {t('register.firstName')}
              </label>
              <input
                id="firstName"
                type="text"
                autoComplete="given-name"
                required
                minLength={3}
                value={form.firstName}
                onChange={(e) => { updateField('firstName', e.target.value); setFirstNameError(null) }}
                className="w-full px-3 py-2 bg-surface-800 border border-surface-700 rounded-lg text-surface-100 placeholder-surface-500 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent"
              />
              {firstNameError && <p className="text-xs text-rose-400/80 mt-1">{firstNameError}</p>}
            </div>
            <div>
              <label htmlFor="lastName" className="block text-sm font-medium text-surface-300 mb-1">
                {t('register.lastName')}
              </label>
              <input
                id="lastName"
                type="text"
                autoComplete="family-name"
                required
                minLength={3}
                value={form.lastName}
                onChange={(e) => { updateField('lastName', e.target.value); setLastNameError(null) }}
                className="w-full px-3 py-2 bg-surface-800 border border-surface-700 rounded-lg text-surface-100 placeholder-surface-500 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent"
              />
              {lastNameError && <p className="text-xs text-rose-400/80 mt-1">{lastNameError}</p>}
            </div>
          </div>

          <div>
            <label htmlFor="email" className="block text-sm font-medium text-surface-300 mb-1">
              {t('register.email')}
            </label>
            <input
              id="email"
              type="email"
              autoComplete="email"
              required
              value={form.email}
              onChange={(e) => updateField('email', e.target.value)}
              className="w-full px-3 py-2 bg-surface-800 border border-surface-700 rounded-lg text-surface-100 placeholder-surface-500 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent"
              placeholder={t('register.emailPlaceholder')}
            />
          </div>

          <div>
            <label htmlFor="phone" className="block text-sm font-medium text-surface-300 mb-1">
              {t('register.phone')}
            </label>
            <input
              id="phone"
              type="tel"
              autoComplete="tel"
              required
              value={form.phone}
              onChange={(e) => { updateField('phone', e.target.value); setPhoneError(null) }}
              className="w-full px-3 py-2 bg-surface-800 border border-surface-700 rounded-lg text-surface-100 placeholder-surface-500 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent"
              placeholder={t('register.phonePlaceholder')}
            />
            {phoneError && <p className="text-xs text-rose-400/80 mt-1">{phoneError}</p>}
          </div>

          <div>
            <label htmlFor="password" className="block text-sm font-medium text-surface-300 mb-1">
              {t('register.password')}
            </label>
            <input
              id="password"
              type="password"
              autoComplete="new-password"
              required
              minLength={10}
              value={form.password}
              onChange={(e) => updateField('password', e.target.value)}
              className="w-full px-3 py-2 bg-surface-800 border border-surface-700 rounded-lg text-surface-100 placeholder-surface-500 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent"
            />
            <PasswordStrengthMeter password={form.password} />
            <p className="text-xs text-surface-500 mt-1">
              {t('register.passwordHint')}
            </p>
          </div>

          <div>
            <label htmlFor="confirmPassword" className="block text-sm font-medium text-surface-300 mb-1">
              {t('register.confirmPassword')}
            </label>
            <input
              id="confirmPassword"
              type="password"
              autoComplete="new-password"
              required
              value={form.confirmPassword}
              onChange={(e) => updateField('confirmPassword', e.target.value)}
              className="w-full px-3 py-2 bg-surface-800 border border-surface-700 rounded-lg text-surface-100 placeholder-surface-500 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent"
            />
          </div>

          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={newsletterSubscribed}
              onChange={(e) => setNewsletterSubscribed(e.target.checked)}
              className="mt-0.5 w-4 h-4 rounded border-surface-600 bg-surface-800 text-primary-500 focus:ring-primary-500 focus:ring-offset-0 flex-shrink-0"
            />
            <span className="text-sm text-surface-300">
              {t('register.newsletter')}
              <span className="block text-xs text-surface-500 mt-0.5">{t('register.newsletterHint')}</span>
            </span>
          </label>

          {error && (
            <p className="text-sm text-rose-400/80">{error}</p>
          )}

          <Button type="submit" variant="primary" className="w-full" loading={loading}>
            {t('register.submit')}
          </Button>

          <p className="text-center text-xs text-surface-500">
            <Trans
              i18nKey="register.privacyNotice"
              ns="auth"
              components={{
                1: <Link to="/polityka-prywatnosci" target="_blank" className="text-surface-400 hover:text-primary-400 underline transition-colors" />,
              }}
            />
          </p>
        </form>

        <GoogleSignIn />

        <p className="mt-6 text-center text-sm text-surface-400">
          {t('register.hasAccount')}{' '}
          <Link to="/login" className="text-primary-400 hover:text-primary-300">
            {t('register.login')}
          </Link>
        </p>
      </div>
    </div>
  )
}
