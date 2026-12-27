import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'pl', changeLanguage: () => {} } }),
  initReactI18next: { type: '3rdParty', init: () => {} },
}))

const getCurrentUser = vi.fn()
vi.mock('../api/client', () => ({
  authApi: {
    getCurrentUser: () => getCurrentUser(),
    logout: () => {},
  },
}))

import { AuthProvider, useAuth } from './AuthContext'
import { ApiError } from '../utils/errors'
import { clearTokens, hasTokens, saveTokens } from '../utils/tokenStorage'
import { readDraft, writeDraft } from '../utils/draftStorage'

function Probe() {
  const { user, isLoading, sessionUnknown } = useAuth()
  if (isLoading) return <span>loading</span>
  return (
    <>
      <span>{user ? `user:${user.email}` : 'anonymous'}</span>
      <span>{sessionUnknown ? 'session:unknown' : 'session:known'}</span>
    </>
  )
}

function renderProvider() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <Probe />
      </AuthProvider>
    </QueryClientProvider>,
  )
}

/**
 * Loading the session on mount is one `/user/me`, and it used to wipe the tokens whenever that
 * call failed for ANY reason. So a burst of clicks that tripped the 429 limiter, followed by a
 * refresh of the page, logged the user out of an account that was never in question.
 */
describe('AuthProvider session bootstrap', () => {
  beforeEach(() => {
    localStorage.clear()
    saveTokens({ accessToken: 'access-token', refreshToken: 'refresh-token', expiresIn: 900 })
    getCurrentUser.mockReset()
  })

  afterEach(() => {
    localStorage.clear()
  })

  it('shouldKeepTheTokensWhenTheProfileCallIsRateLimited', async () => {
    getCurrentUser.mockRejectedValue(new ApiError('Zbyt wiele żądań', 429, 'TOO_MANY_REQUESTS', 60))

    renderProvider()

    await waitFor(() => expect(screen.getByText('anonymous')).toBeInTheDocument())
    expect(hasTokens(), 'a reload once the minute passes must find the session intact').toBe(true)
  })

  it('shouldKeepTheTokensWhenTheProfileCallCannotReachTheServer', async () => {
    getCurrentUser.mockRejectedValue(new TypeError('Failed to fetch'))

    renderProvider()

    await waitFor(() => expect(screen.getByText('anonymous')).toBeInTheDocument())
    expect(hasTokens()).toBe(true)
  })

  it('shouldClearTheTokensWhenTheServerRefusesThem', async () => {
    getCurrentUser.mockRejectedValue(new ApiError('Unauthorized', 401))

    renderProvider()

    await waitFor(() => expect(screen.getByText('anonymous')).toBeInTheDocument())
    expect(hasTokens(), 'a refused token really is the end of the session').toBe(false)
  })

  it('shouldLoadTheUserWhenTheProfileCallSucceeds', async () => {
    getCurrentUser.mockResolvedValue({ email: 'coach@nextsteppro.pl', preferredLanguage: 'pl' })

    renderProvider()

    await waitFor(() => expect(screen.getByText('user:coach@nextsteppro.pl')).toBeInTheDocument())
    expect(hasTokens()).toBe(true)
  })
})

/**
 * Keeping the tokens was only half the job, and the missing half was the expensive one.
 *
 * With `user` left null the route guards read "not logged in" and redirected: AdminRoute to `/`,
 * ProtectedRoute to `/login`, both with `replace`, which erases the address from history. Router
 * navigation never reaches the beforeunload guard either, so a half-written article went with it —
 * all because one request came back 429, 500, or not at all. `sessionUnknown` is how the guards
 * learn the difference between "refused" and "could not ask".
 */
describe('AuthProvider tells the guards apart from a real logout', () => {
  beforeEach(() => {
    localStorage.clear()
    saveTokens({ accessToken: 'access-token', refreshToken: 'refresh-token', expiresIn: 900 })
    getCurrentUser.mockReset()
  })

  afterEach(() => {
    localStorage.clear()
  })

  it.each([
    ['rate limited', new ApiError('Zbyt wiele żądań', 429, 'TOO_MANY_REQUESTS', 60)],
    ['server error', new ApiError('Błąd serwera', 500)],
    ['no network at all', new TypeError('Failed to fetch')],
  ])('shouldReportTheSessionAsUnknownWhenTheProfileCallFailsWith%sAndNoRefusal', async (_label, error) => {
    getCurrentUser.mockRejectedValue(error)

    renderProvider()

    await waitFor(() => expect(screen.getByText('session:unknown')).toBeInTheDocument())
    expect(hasTokens()).toBe(true)
  })

  it('shouldNotReportTheSessionAsUnknownWhenTheServerActuallyRefusedIt', async () => {
    getCurrentUser.mockRejectedValue(new ApiError('Unauthorized', 401))

    renderProvider()

    await waitFor(() => expect(screen.getByText('anonymous')).toBeInTheDocument())
    // A refusal is an answer. The guards must send this person to the login page, not hold them.
    expect(screen.getByText('session:known')).toBeInTheDocument()
    expect(hasTokens()).toBe(false)
  })

  it('shouldNotReportTheSessionAsUnknownWhenThereAreNoTokensToBeginWith', async () => {
    localStorage.clear()
    getCurrentUser.mockResolvedValue({ email: 'nobody@x.pl', preferredLanguage: 'pl' })

    renderProvider()

    await waitFor(() => expect(screen.getByText('anonymous')).toBeInTheDocument())
    expect(screen.getByText('session:known')).toBeInTheDocument()
  })

  it('shouldClearTheUnknownFlagOnceTheProfileCallSucceeds', async () => {
    getCurrentUser.mockResolvedValue({ email: 'coach@nextsteppro.pl', preferredLanguage: 'pl' })

    renderProvider()

    await waitFor(() => expect(screen.getByText('user:coach@nextsteppro.pl')).toBeInTheDocument())
    expect(screen.getByText('session:known')).toBeInTheDocument()
  })
})

/**
 * Editor drafts can hold health data (training plans, thread messages) on a device that may be
 * shared. Signing in drops every other account's; signing out drops all of them.
 */
describe('AuthProvider and editor drafts', () => {
  beforeEach(() => {
    localStorage.clear()
    saveTokens({ accessToken: 'access-token', refreshToken: 'refresh-token', expiresIn: 900 })
    getCurrentUser.mockReset()
  })

  afterEach(() => {
    localStorage.clear()
  })

  function LogoutProbe() {
    const { user, logout } = useAuth()
    return user ? <button onClick={logout}>logout</button> : <span>anonymous</span>
  }

  it('shouldDropAnotherAccountsDraftsWhenSomeoneSignsIn', async () => {
    writeDraft('someone-else', 'mail', { savedAt: Date.now(), baseline: null, data: 'theirs' })
    writeDraft('u1', 'mail', { savedAt: Date.now(), baseline: null, data: 'mine' })
    getCurrentUser.mockResolvedValue({ id: 'u1', email: 'coach@nextsteppro.pl', preferredLanguage: 'pl' })

    renderProvider()

    await waitFor(() => expect(readDraft('someone-else', 'mail')).toBeNull())
    expect(readDraft('u1', 'mail')?.data).toBe('mine')
  })

  it('shouldClearEveryDraftOnLogout', async () => {
    writeDraft('u1', 'mail', { savedAt: Date.now(), baseline: null, data: 'mine' })
    getCurrentUser.mockResolvedValue({ id: 'u1', email: 'coach@nextsteppro.pl', preferredLanguage: 'pl' })
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <LogoutProbe />
        </AuthProvider>
      </QueryClientProvider>,
    )

    fireEvent.click(await screen.findByText('logout'))

    await waitFor(() => expect(readDraft('u1', 'mail')).toBeNull())
  })
})

/**
 * Tokens live in localStorage, which every tab shares, but the signed-in user lives in each tab's
 * memory. Signing out in one left the others showing the account — name, plan, chat — to whoever
 * sat down at that computer next.
 */
describe('AuthProvider and the other tabs', () => {
  beforeEach(() => {
    localStorage.clear()
    saveTokens({ accessToken: 'access-token', refreshToken: 'refresh-token', expiresIn: 900 })
    getCurrentUser.mockReset()
    getCurrentUser.mockResolvedValue({ id: 'u1', email: 'coach@nextsteppro.pl', preferredLanguage: 'pl' })
  })

  afterEach(() => {
    localStorage.clear()
  })

  const otherTabWrote = (key: string | null, newValue: string | null) =>
    act(() => { window.dispatchEvent(new StorageEvent('storage', { key, newValue })) })

  it('shouldSignOutHereWhenAnotherTabSignsOut', async () => {
    renderProvider()
    await waitFor(() => expect(screen.getByText('user:coach@nextsteppro.pl')).toBeInTheDocument())

    clearTokens()
    otherTabWrote('nsp_refresh_token', null)

    expect(screen.getByText('anonymous')).toBeInTheDocument()
    expect(screen.getByText('session:known')).toBeInTheDocument()
  })

  it('shouldStaySignedInWhenAnotherTabOnlyRefreshesTheTokens', async () => {
    renderProvider()
    await waitFor(() => expect(screen.getByText('user:coach@nextsteppro.pl')).toBeInTheDocument())

    saveTokens({ accessToken: 'newer', refreshToken: 'newer', expiresIn: 900 })
    otherTabWrote('nsp_refresh_token', 'newer')
    otherTabWrote('some-draft', null)

    expect(screen.getByText('user:coach@nextsteppro.pl')).toBeInTheDocument()
  })
})
