const REDIRECT_KEY = 'nsp_redirect_after_login'

export function saveRedirectPath(path: string): void {
  sessionStorage.setItem(REDIRECT_KEY, path)
}

export function consumeRedirectPath(): string | null {
  const path = sessionStorage.getItem(REDIRECT_KEY)
  sessionStorage.removeItem(REDIRECT_KEY)
  return path?.startsWith('/') && staysOnThisSite(path) ? path : null
}

/** `//host` and `/\host` start with a slash too, and a browser follows both to another site. */
function staysOnThisSite(path: string): boolean {
  try {
    return new URL(path, window.location.origin).origin === window.location.origin
  } catch {
    return false
  }
}
