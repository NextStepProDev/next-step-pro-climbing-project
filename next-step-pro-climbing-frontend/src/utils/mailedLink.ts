const REGISTERED_AT_KEY = 'nsp_registered_at'

/** As long as the confirmation link itself lives (VerificationLinkIssuer.LIFETIME on the backend). */
const REMEMBER_MS = 24 * 60 * 60 * 1000

/**
 * The one-time token from a link we mailed. It follows '#', which a browser never sends to any
 * server, so it stays out of access logs. '?token=' is how links used to look; those already in
 * somebody's inbox have to work until they expire.
 */
export function tokenFromLink({ hash, search }: { hash: string; search: string }): string | null {
  return new URLSearchParams(hash.slice(1)).get('token') ?? new URLSearchParams(search).get('token')
}

/**
 * Remembers that somebody registered in THIS browser, so the link from the mail can confirm the
 * address without another click. Anywhere else the page asks first: the mail goes to whoever owns
 * the address, and that need not be the person who typed it into the form.
 *
 * Storage can be unavailable (private mode, blocked site data). Then the page simply asks.
 */
export function rememberRegistration(): void {
  try {
    localStorage.setItem(REGISTERED_AT_KEY, String(Date.now()))
  } catch {
    // The button on the confirmation page covers it.
  }
}

export function registeredInThisBrowser(): boolean {
  try {
    const at = Number(localStorage.getItem(REGISTERED_AT_KEY))
    return at > 0 && Date.now() - at < REMEMBER_MS
  } catch {
    return false
  }
}

export function forgetRegistration(): void {
  try {
    localStorage.removeItem(REGISTERED_AT_KEY)
  } catch {
    // Nothing was stored either.
  }
}
