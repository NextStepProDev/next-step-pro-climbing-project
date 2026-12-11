import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { SettingsPage } from './SettingsPage'
import type { User } from '../types'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'pl', changeLanguage: vi.fn() } }),
  initReactI18next: { type: '3rdParty', init: () => {} },
}))

let currentUser: Partial<User> = {}
const refreshUser = vi.fn()
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: currentUser, logout: vi.fn(), refreshUser }),
}))
vi.mock('../context/ThemeContext', () => ({ useTheme: () => ({ theme: 'dark', setTheme: vi.fn() }) }))
vi.mock('../context/ToastContext', () => ({ useToast: () => ({ showToast: vi.fn() }) }))

const updateChatReplyMail = vi.fn()
vi.mock('../api/client', () => ({
  authApi: { updateChatReplyMail: (...a: unknown[]) => updateChatReplyMail(...a) },
}))

function renderPage() {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <SettingsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

const chatSwitch = () => screen.queryByRole('switch', { name: 'notifications.chatReplies' })

describe('SettingsPage — mail on a chat reply (V113)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    updateChatReplyMail.mockResolvedValue(undefined)
    refreshUser.mockResolvedValue(undefined)
    currentUser = { id: 'u-1', isAdmin: false, emailNotificationsEnabled: true, chatReplyMail: false }
  })

  it('starts switched off and switches on through its own endpoint', async () => {
    const user = userEvent.setup()
    renderPage()

    const toggle = chatSwitch()!
    expect(toggle).not.toBeChecked()
    await user.click(toggle)

    await waitFor(() => expect(updateChatReplyMail).toHaveBeenCalledWith(true))
  })

  // The main switch wins on the server; a live-looking switch here would promise a mail that never comes.
  it('is greyed out, and says why, while all e-mail notifications are off', () => {
    currentUser = { ...currentUser, emailNotificationsEnabled: false, chatReplyMail: true }
    renderPage()

    expect(chatSwitch()).toBeDisabled()
    expect(chatSwitch()).toBeChecked()
    expect(screen.getByText('notifications.chatRepliesNeedsMail')).toBeInTheDocument()
  })

  it('is not offered to an admin, who has no chat of their own', () => {
    currentUser = { ...currentUser, isAdmin: true }
    renderPage()

    expect(chatSwitch()).toBeNull()
  })
})
