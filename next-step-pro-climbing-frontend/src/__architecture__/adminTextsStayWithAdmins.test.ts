import { readFileSync, readdirSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * The panel's texts are as big as everything else a visitor reads, so they are downloaded only when
 * a component asks for them. One `useTranslation('admin')` in a component visitors can open brings
 * the download back for everybody, and nothing on screen shows it.
 */
const SRC = join(__dirname, '..')
const ADMIN_DIRS = ['pages/admin/', 'components/admin/']

/** Outside the panel's folders, but rendered for an admin only. */
const RENDERED_FOR_ADMINS_ONLY = [
  'components/gallery/AdminArticleGallery.tsx',
  'components/ui/BioBlockEditor.tsx',
  'components/ui/CoursePreviewModal.tsx',
  'components/ui/FileUpload.tsx',
  'components/ui/FocalPointEditor.tsx',
  'components/ui/GalleryPickerModal.tsx',
  'components/ui/InviteNotifySection.tsx',
  'components/ui/InvitedUsersPicker.tsx',
  'components/ui/MailedInvitesWarning.tsx',
  'components/ui/MediaPickerModal.tsx',
  'components/ui/NewsPreviewModal.tsx',
  'components/ui/UserSearchSelect.tsx',
  'pages/AdminPage.tsx',
]

const sources = readdirSync(SRC, { recursive: true, encoding: 'utf-8' })
  .filter(file => /\.tsx?$/.test(file) && !/\.test\./.test(file))
  .map(file => ({ file: relative('.', file), code: readFileSync(join(SRC, file), 'utf-8') }))

describe("the panel's texts", () => {
  it('are requested only by components an admin sees', () => {
    const asking = sources
      .filter(({ file }) => !ADMIN_DIRS.some(dir => file.startsWith(dir)))
      .filter(({ code }) => /useTranslation\(\s*(?:'admin'|"admin"|\[[^\]]*['"]admin['"])/.test(code))
      .map(({ file }) => file)
      .sort()

    expect(asking).toEqual(RENDERED_FOR_ADMINS_ONLY)
  })
})
