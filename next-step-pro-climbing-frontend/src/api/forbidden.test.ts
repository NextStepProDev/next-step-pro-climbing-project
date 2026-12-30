import { describe, it, expect, afterEach, beforeAll, beforeEach, vi } from 'vitest'
import i18n, { i18nReady } from '../i18n'
import { loginUser } from './auth'
import { authApi } from './client'
import { saveTokens } from '../utils/tokenStorage'

/**
 * A 403 the application did not write (no message: CORS, a proxy, a firewall) was stopped in front of
 * it. Found in Mocny Grzbiet's manual testing (02.12.2026): logging in from a phone on the dev server
 * failed with a bare 403 and a message that pointed at the account. Every 403 this application sends
 * carries a message (SecurityConfig, GlobalExceptionHandler), and that one is still shown as is.
 */

/** The text for a key — failing if the key is missing, when i18n would hand the key itself back. */
function message(key: string): string {
  expect(i18n.exists(key, { ns: 'errors' }), key).toBe(true)
  return i18n.t(key, { ns: 'errors' })
}

beforeAll(() => i18nReady)

const bare403 = () => new Response('Invalid CORS request', { status: 403 })

describe('a 403 the application did not send', () => {
  beforeEach(() => {
    localStorage.clear()
    saveTokens({ accessToken: 'access-token', refreshToken: 'refresh-token', expiresIn: 900 })
  })
  afterEach(() => vi.restoreAllMocks())

  it('login says it is not about the account', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(bare403())

    const error = await loginUser({ email: 'anna@test.com', password: 'x' }).catch(e => e)

    expect(error.status).toBe(403)
    expect(error.message).toBe(message('rejected'))
  })

  it('any other request says the same', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(bare403())

    await expect(authApi.getCurrentUser()).rejects.toThrow(message('rejected'))
  })

  it('keeps the message the application gave its own 403', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(
      JSON.stringify({ code: 'FORBIDDEN', message: 'Konto jest zablokowane' }),
      { status: 403, headers: { 'Content-Type': 'application/json' } },
    ))

    await expect(loginUser({ email: 'anna@test.com', password: 'x' })).rejects.toThrow('Konto jest zablokowane')
  })
})
