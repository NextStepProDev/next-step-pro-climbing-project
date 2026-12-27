import i18n from '../i18n'

export function validateName(name: string): string | null {
  if (name.trim().length < 3) {
    return i18n.t('validation.nameTooShort', { ns: 'errors' })
  }
  return null
}

export function validatePhone(phone: string): string | null {
  if (!/^\+[0-9]{1,4}[0-9]{9}$/.test(phone)) {
    return i18n.t('validation.phoneInvalid', { ns: 'errors' })
  }
  return null
}

export function validatePassword(password: string, confirmPassword: string): string | null {
  if (password !== confirmPassword) {
    return i18n.t('validation.passwordsMismatch', { ns: 'errors' })
  }
  if (password.length < 10) {
    return i18n.t('validation.passwordTooShort', { ns: 'errors' })
  }
  // The server's limit is in bytes (BCrypt reads 72), so an accented letter counts twice.
  if (new TextEncoder().encode(password).length > 72) {
    return i18n.t('validation.passwordTooLong', { ns: 'errors' })
  }
  return null
}
