import { describe, it, expect, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { TeamPage } from './TeamPage'
import type { InstructorPublic } from '../types'

vi.mock('react-i18next', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-i18next')>()),
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'pl', on: () => {}, off: () => {} } }),
}))

const member: InstructorPublic = {
  id: 'member-1',
  firstName: 'Ola',
  lastName: 'Skała',
  photoUrl: null,
  focalPointX: null,
  focalPointY: null,
  bio: null,
  certifications: null,
  badgeUrl: null,
  memberType: 'INSTRUCTOR',
  profile8aUrl: null,
  createdAt: '2026-01-01T00:00:00Z',
  language: 'pl',
  translationGroupId: 'group-1',
}

vi.mock('../api/client', () => ({
  instructorApi: { getAll: () => Promise.resolve([member]) },
}))

function renderOpenMember() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/team/instruktorzy/member-1?lang=pl']}>
        <Routes>
          <Route path="/team/instruktorzy" element={<TeamPage memberType="INSTRUCTOR" />} />
          <Route path="/team/instruktorzy/:memberId" element={<TeamPage memberType="INSTRUCTOR" />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

/* The member card keeps its own frame instead of `Modal`, and lacked what Modal gives every other
   dialog: Escape did nothing and the page underneath kept scrolling. */
describe('TeamPage — member card', () => {
  it('closes on Escape', async () => {
    const user = userEvent.setup()
    renderOpenMember()
    expect(await screen.findByRole('dialog')).toBeTruthy()

    await user.keyboard('{Escape}')

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('locks the page behind it while open', async () => {
    renderOpenMember()
    await screen.findByRole('dialog')

    expect(document.body.style.overflow).toBe('hidden')
  })
})
