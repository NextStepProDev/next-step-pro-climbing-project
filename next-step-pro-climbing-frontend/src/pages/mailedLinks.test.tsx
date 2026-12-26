import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { VerifyEmailPage } from './VerifyEmailPage'
import { ResetPasswordPage } from './ResetPasswordPage'
import { rememberRegistration } from '../utils/mailedLink'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'pl' } }),
  initReactI18next: { type: '3rdParty', init: () => {} },
}))

const verifyEmail = vi.fn()
const resetPassword = vi.fn()
vi.mock('../api/auth', () => ({
  verifyEmail: (...a: unknown[]) => verifyEmail(...a),
  resendVerificationByToken: vi.fn(),
  resetPassword: (...a: unknown[]) => resetPassword(...a),
}))
vi.mock('../components/ui/PasswordStrengthMeter', () => ({ PasswordStrengthMeter: () => null }))

const open = (url: string, page: React.ReactElement) =>
  render(<MemoryRouter initialEntries={[url]}>{page}</MemoryRouter>)

describe('links from our mails', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    verifyEmail.mockResolvedValue({ message: 'ok' })
    resetPassword.mockResolvedValue({ message: 'ok' })
  })

  it('asks before confirming in a browser that did not register', async () => {
    // Somebody else may have typed this address, and one click on a mail must not finish their work.
    open('/verify-email#token=abc', <VerifyEmailPage />)

    expect(screen.getByText('verify.confirmText')).toBeInTheDocument()
    expect(verifyEmail).not.toHaveBeenCalled()

    await userEvent.click(screen.getByRole('button', { name: 'verify.confirmButton' }))

    expect(verifyEmail).toHaveBeenCalledWith('abc')
    expect(await screen.findByText('verify.successTitle')).toBeInTheDocument()
  })

  it('confirms by itself in the browser that registered, once', async () => {
    rememberRegistration()

    const first = open('/verify-email#token=abc', <VerifyEmailPage />)
    expect(await screen.findByText('verify.successTitle')).toBeInTheDocument()
    expect(verifyEmail).toHaveBeenCalledWith('abc')
    first.unmount()

    // The registration it stood for is done; the next link in this browser may be anybody's.
    open('/verify-email#token=xyz', <VerifyEmailPage />)
    expect(screen.getByRole('button', { name: 'verify.confirmButton' })).toBeInTheDocument()
    expect(verifyEmail).toHaveBeenCalledTimes(1)
  })

  it('no longer confirms by itself once the mailed link would have expired', () => {
    vi.useFakeTimers({ now: new Date('2026-12-26T10:00:00Z') })
    try {
      rememberRegistration()
      vi.setSystemTime(new Date('2026-12-27T10:00:01Z'))
      open('/verify-email#token=abc', <VerifyEmailPage />)
      expect(screen.getByRole('button', { name: 'verify.confirmButton' })).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('still opens links mailed before the token moved behind the #', async () => {
    rememberRegistration()
    open('/verify-email?token=old', <VerifyEmailPage />)
    await waitFor(() => expect(verifyEmail).toHaveBeenCalledWith('old'))
  })

  it.each(['/reset-password#token=abc', '/reset-password?token=abc'])('resets the password from %s', async (url) => {
    const { container } = open(url, <ResetPasswordPage />)

    await userEvent.type(container.querySelector('#password')!, 'Wspinaczka2026!')
    await userEvent.type(container.querySelector('#confirmPassword')!, 'Wspinaczka2026!')
    await userEvent.click(screen.getByRole('button', { name: 'resetPassword.submit' }))

    expect(resetPassword).toHaveBeenCalledWith('abc', 'Wspinaczka2026!')
  })
})
