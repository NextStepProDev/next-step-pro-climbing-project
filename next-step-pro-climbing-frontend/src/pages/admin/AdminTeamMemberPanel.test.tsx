import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AdminTeamMemberPanel } from './AdminTeamMemberPanel'
import type { InstructorAdmin } from '../../types'

vi.mock('react-i18next', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-i18next')>()),
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'pl' } }),
}))

const photo = new File(['a'], 'a.jpg', { type: 'image/jpeg' })
vi.mock('../../components/ui/FileUpload', () => ({
  FileUpload: ({ onFileSelect }: { onFileSelect: (files: File[]) => void }) => (
    <button type="button" onClick={() => onFileSelect([photo])}>pick</button>
  ),
}))

let member: InstructorAdmin
vi.mock('../../api/client', () => ({
  adminAssetsApi: { list: () => Promise.resolve([]) },
  galleryApi: { getAlbums: () => Promise.resolve([]) },
  adminInstructorApi: {
    getAll: () => Promise.resolve([member]),
    uploadPhoto: () => {
      member = { ...member, photoUrl: '/api/files/instructors/nowe.jpg' }
      return Promise.resolve()
    },
  },
}))

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => 'blob:x')
  URL.revokeObjectURL = vi.fn()
  member = {
    id: 'm1', firstName: 'Ola', lastName: 'Nowak', bio: '', certifications: null, photoUrl: null,
    focalPointX: null, focalPointY: null, badgeUrl: null, displayOrder: 0, active: true,
    memberType: 'INSTRUCTOR', profile8aUrl: null, language: 'pl', translationGroupId: 'g1',
  } as unknown as InstructorAdmin
})

/* The photo window opens on top of a half-written profile. Closing it, or finishing the upload,
   used to take the whole editor away without a question. */
describe('AdminTeamMemberPanel — changing the photo in the middle of an edit', () => {
  async function editThenOpenPhoto() {
    const user = userEvent.setup()
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <AdminTeamMemberPanel memberType="INSTRUCTOR" />
      </QueryClientProvider>,
    )
    await user.click((await screen.findAllByTitle('teamAdmin.editLanguage'))[0])
    await user.type(screen.getByLabelText('teamAdmin.firstName'), ' Maria')
    await user.click(screen.getByRole('button', { name: /teamAdmin.changePhoto/ }))
    return { user, dialog: screen.getAllByRole('dialog').at(-1)! }
  }

  it('should keep what was typed when the photo window is cancelled', async () => {
    const { user, dialog } = await editThenOpenPhoto()
    await user.click(within(dialog).getByRole('button', { name: 'teamAdmin.cancel' }))
    expect(screen.getByLabelText('teamAdmin.firstName')).toHaveValue('Ola Maria')
  })

  it('should keep it after the upload too, and show the new photo', async () => {
    const { user, dialog } = await editThenOpenPhoto()
    await user.click(within(dialog).getByText('pick'))
    await user.click(within(dialog).getByRole('button', { name: 'teamAdmin.upload' }))

    await waitFor(() => expect(screen.queryByText('teamAdmin.uploadPhotoTitle')).not.toBeInTheDocument())
    expect(screen.getByLabelText('teamAdmin.firstName')).toHaveValue('Ola Maria')
    await waitFor(() => expect(screen.getByRole('dialog').querySelector('img'))
      .toHaveAttribute('src', '/api/files/instructors/nowe.jpg'))
  })
})
