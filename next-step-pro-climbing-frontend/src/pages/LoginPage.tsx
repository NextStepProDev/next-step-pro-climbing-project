import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Trans, useTranslation } from 'react-i18next'
import { useAuth } from '../context/AuthContext'
import { consumeRedirectPath } from '../utils/redirect'
import { ApiError, getErrorMessage } from '../utils/errors'
import { Button } from '../components/ui/Button'
import { GoogleSignIn } from '../components/ui/GoogleSignIn'
import { SuccessCheckmark } from '../components/ui/SuccessCheckmark'
import { useThemeLogo } from '../hooks/useThemeLogo'

export function LoginPage() {
  const { t } = useTranslation('auth')
  const { login } = useAuth()
  const logo = useThemeLogo()
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [unverified, setUnverified] = useState(false)
  const [loading, setLoading] = useState(false)
  const [showSuccess, setShowSuccess] = useState(false)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setLoading(true)

    try {
      await login(email, password)
      setShowSuccess(true)
    } catch (err) {
      setError(getErrorMessage(err))
      // The one refusal with somewhere to go: the account exists and the password was right, only
      // the address was never confirmed. Offering the new link beside the error beats leaving it to
      // be found among the three links at the foot of the page.
      setUnverified(err instanceof ApiError && err.code === 'EMAIL_NOT_VERIFIED')
      setLoading(false)
    }
  }

  return (
    <>
    {showSuccess && <SuccessCheckmark onDone={() => navigate(consumeRedirectPath() || '/', { replace: true })} />}
    <div className="flex flex-col items-center justify-center min-h-[60vh] px-4">
      <div className="bg-surface-900 rounded-xl p-8 max-w-md w-full border border-surface-800">
        <div className="text-center mb-6">
          <img src={logo} alt="Next Step Pro Climbing" className="h-16 mx-auto mb-4" />
          <h1 className="text-2xl font-bold text-surface-100">{t('login.title')}</h1>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="email" className="block text-sm font-medium text-surface-300 mb-1">
              {t('login.email')}
            </label>
            <input
              id="email"
              type="email"
              autoComplete="username"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3 py-2 bg-surface-800 border border-surface-700 rounded-lg text-surface-100 placeholder-surface-500 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent"
              placeholder={t('login.emailPlaceholder')}
            />
          </div>

          <div>
            <label htmlFor="password" className="block text-sm font-medium text-surface-300 mb-1">
              {t('login.password')}
            </label>
            <input
              id="password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-3 py-2 bg-surface-800 border border-surface-700 rounded-lg text-surface-100 placeholder-surface-500 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent"
              placeholder={t('login.passwordPlaceholder')}
            />
          </div>

          {error && (
            <div className="space-y-1">
              <p className="text-sm text-rose-400/80">{error}</p>
              {unverified && (
                <p className="text-sm">
                  <Link to="/resend-verification" className="text-primary-400 hover:text-primary-300">
                    {t('login.resendVerification')}
                  </Link>
                </p>
              )}
            </div>
          )}

          <Button type="submit" variant="primary" className="w-full" loading={loading}>
            {t('login.submit')}
          </Button>
        </form>

        <GoogleSignIn />

        {/* GDPR information duty (art. 13) at the moment data is collected: Google login
            creates an account, so the policy is available right here before the user clicks. */}
        <p className="mt-3 text-center text-xs text-surface-500 leading-relaxed">
          <Trans
            i18nKey="oauth.privacyNotice"
            ns="auth"
            components={{
              1: <Link to="/polityka-prywatnosci" target="_blank" className="text-surface-400 hover:text-primary-400 underline transition-colors" />,
            }}
          />
        </p>

        <div className="mt-6 space-y-2 text-center text-sm">
          <p className="text-surface-400">
            {t('login.noAccount')}{' '}
            <Link to="/register" className="text-primary-400 hover:text-primary-300">
              {t('login.register')}
            </Link>
          </p>
          <p className="text-surface-400">
            <Link to="/forgot-password" className="text-primary-400 hover:text-primary-300">
              {t('login.forgotPassword')}
            </Link>
          </p>
          <p className="text-surface-400">
            <Link to="/resend-verification" className="text-primary-400 hover:text-primary-300">
              {t('login.resendVerification')}
            </Link>
          </p>
        </div>
      </div>
    </div>
    </>
  )
}
