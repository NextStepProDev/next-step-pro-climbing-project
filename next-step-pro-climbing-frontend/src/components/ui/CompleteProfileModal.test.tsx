import { describe, it, expect, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { CompleteProfileModal } from './CompleteProfileModal'

vi.mock('react-i18next', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-i18next')>()),
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'pl' } }),
}))

// A Google account whose generated nickname fails today's rule (an apostrophe from given_name).
vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'u1', firstName: "D'Arcy", lastName: 'Smith', phone: '', nickname: "d'arcys123" },
    refreshUser: vi.fn().mockResolvedValue(undefined),
  }),
}))

const updateProfile = vi.fn().mockResolvedValue({})
vi.mock('../../api/client', () => ({
  authApi: { updateProfile: (...args: unknown[]) => updateProfile(...args) },
}))

/* The form shows no nickname field, yet it used to send the current nickname back — so an
   invalid generated one made the backend refuse the whole save, phone included, and a person
   who could not add a phone could not book. A field the form does not edit is not sent. */
describe('CompleteProfileModal', () => {
  it('saves the phone without sending the nickname it does not edit', async () => {
    const user = userEvent.setup()
    const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
    render(
      <QueryClientProvider client={client}>
        <CompleteProfileModal onCompleted={vi.fn()} onClose={vi.fn()} />
      </QueryClientProvider>,
    )

    await user.type(screen.getByPlaceholderText('profile.phonePlaceholder'), '+48123456789')
    await user.click(screen.getByText('completeProfile.submit'))

    await waitFor(() => expect(updateProfile).toHaveBeenCalledTimes(1))
    expect(updateProfile.mock.calls[0]).toEqual(["D'Arcy", 'Smith', '+48123456789'])
  })
})
