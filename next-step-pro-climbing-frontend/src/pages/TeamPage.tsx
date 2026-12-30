import { useCallback, useEffect, useRef } from 'react'
import { useFocusTrap } from '../utils/useFocusTrap'
import { useBodyScrollLock } from '../components/ui/scrollLock'
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { useParams, useNavigate, useSearchParams } from 'react-router-dom'
import { PageHead } from '../components/ui/PageHead'
import { User, X, ExternalLink } from 'lucide-react'
import clsx from 'clsx'
import { instructorApi } from '../api/client'
import { TileSkeleton } from '../components/ui/CardSkeleton'
import { QueryError } from '../components/ui/QueryError'
import { ShareButtons } from '../components/ui/ShareButtons'
import { renderRichText } from '../utils/renderRichText'
import { deserializeBio } from '../components/ui/bioBlocks'
import { COURSE_CONTENT_LANGUAGES, getDefaultCourseContentLanguage } from '../constants/courseLanguages'
import type { InstructorPublic, InstructorType } from '../types'

function renderBio(bio: string) {
  const blocks = deserializeBio(bio)
  return blocks.map((block, i) => {
    if (block.type === 'image') {
      return <img key={i} src={block.url} alt={block.alt} className="max-w-full rounded-lg my-2" />
    }
    return (
      <div key={i} className="text-surface-200 whitespace-pre-wrap"
        dangerouslySetInnerHTML={{ __html: renderRichText(block.content) }} />
    )
  })
}

function renderCertifications(text: string) {
  const lines = text.split('\n').filter(l => l.trim())
  return (
    <ul className="space-y-1.5">
      {lines.map((line, i) => (
        <li key={i} className="flex items-start gap-2.5">
          <span className="w-1.5 h-1.5 rounded-full bg-primary-400 mt-2 shrink-0" />
          <span className="text-surface-200">{line}</span>
        </li>
      ))}
    </ul>
  )
}

function MemberTile({
  member,
  onClick,
}: {
  member: InstructorPublic
  onClick: () => void
}) {
  const { t } = useTranslation('common')
  return (
    <button
      onClick={onClick}
      className="group relative aspect-[3/4] w-full overflow-hidden rounded-xl bg-surface-800 border border-transparent hover:border-primary-500/50 hover:-translate-y-0.5 transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
    >
      {member.photoUrl ? (
        <img
          src={member.photoUrl}
          alt={`${member.firstName} ${member.lastName}`}
          loading="lazy"
          className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
          style={
            member.focalPointX != null
              ? { objectPosition: `${member.focalPointX * 100}% ${(member.focalPointY ?? 0.5) * 100}%` }
              : undefined
          }
        />
      ) : (
        <div className="absolute inset-0 flex items-center justify-center bg-surface-700">
          <User className="h-20 w-20 text-surface-500" />
        </div>
      )}

      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />

      {member.badgeUrl && (
        <img
          src={member.badgeUrl}
          alt={t('a11y.badge')}
          className="absolute top-3 right-3 w-14 h-14 rounded-full object-contain drop-shadow-lg"
        />
      )}

      <div className="absolute bottom-0 left-0 right-0 p-4">
        <p className="text-base font-bold text-white leading-tight">
          {member.firstName} {member.lastName}
        </p>
      </div>
    </button>
  )
}

function MemberModal({
  member,
  certificationsLabel,
  aboutLabel,
  onClose,
}: {
  member: InstructorPublic
  certificationsLabel: string
  aboutLabel: string
  onClose: () => void
}) {
  const { t } = useTranslation('common')
  const trapRef = useFocusTrap(true)
  // The card keeps its own frame (photo on top, close button over it) instead of `Modal`, so it
  // owes the two things `Modal` does for every other dialog: the page behind must not scroll,
  // and Escape must close it — it did neither, leaving the X as the only way out.
  useBodyScrollLock(true)
  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      // Same rule as Modal: Escape belongs to the topmost dialog, never one stacked underneath.
      const dialogs = document.querySelectorAll('[role="dialog"]')
      if (dialogs.length > 1 && dialogs[dialogs.length - 1] !== trapRef.current) return
      onClose()
    }
    document.addEventListener('keydown', handleEscape)
    return () => document.removeEventListener('keydown', handleEscape)
  }, [onClose, trapRef])
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" />

      {/* Two boxes, not one: the dialog frame positions the close button, the box inside it does
          the scrolling. They used to be the same element, so the button — absolutely positioned
          against the scroller — travelled up with the photo and left no way out of a scrolled
          card. The dialog role and the focus trap stay on the outer one, so the button remains
          inside the trap and reachable by keyboard. */}
      <div
        ref={trapRef}
        role="dialog"
        aria-modal="true"
        aria-label={`${member.firstName} ${member.lastName}`}
        className="relative z-10 w-full max-w-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          aria-label={t('close')}
          onClick={onClose}
          className="absolute top-4 right-4 z-20 p-2 rounded-full bg-surface-800 hover:bg-surface-700 text-surface-300 hover:text-surface-100 transition-colors"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="max-h-[90vh] overflow-y-auto rounded-2xl bg-surface-900 border border-surface-700 shadow-2xl">

        <div className="relative h-[28rem] md:h-[32rem] w-full overflow-hidden rounded-t-2xl bg-surface-800">
          {member.photoUrl ? (
            <img
              src={member.photoUrl}
              alt={`${member.firstName} ${member.lastName}`}
              className="h-full w-full object-cover"
              style={
                member.focalPointX != null
                  ? { objectPosition: `${member.focalPointX * 100}% ${(member.focalPointY ?? 0.5) * 100}%` }
                  : undefined
              }
            />
          ) : (
            <div className="flex h-full items-center justify-center">
              <User className="h-24 w-24 text-surface-500" />
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-surface-900 via-surface-900/30 to-transparent" />

          {member.badgeUrl && (
            <img
              src={member.badgeUrl}
              alt={t('a11y.badge')}
              className="absolute top-4 right-14 w-16 h-16 rounded-full object-contain drop-shadow-lg"
            />
          )}

          <div className="absolute bottom-0 left-0 p-6 space-y-2">
            <h2 className="text-3xl font-bold text-surface-50">
              {member.firstName} {member.lastName}
            </h2>
            <div className="flex items-center gap-3 flex-wrap">
              {member.profile8aUrl && (
                <a
                  href={member.profile8aUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-400 hover:bg-amber-500/30 transition-colors text-sm font-medium"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  {t('team.profile8aLink')}
                </a>
              )}
              <ShareButtons title={`${member.firstName} ${member.lastName}`} />
            </div>
          </div>
        </div>

        <div className="p-6 space-y-5">
          {member.certifications && (
            <div className="space-y-2">
              <h3 className="text-xs font-bold tracking-widest uppercase text-primary-400">
                {certificationsLabel}
              </h3>
              {renderCertifications(member.certifications)}
            </div>
          )}
          {member.bio && (
            <div className="space-y-2">
              <h3 className="text-xs font-bold tracking-widest uppercase text-primary-400">
                {aboutLabel}
              </h3>
              <div className="text-surface-200">{renderBio(member.bio)}</div>
            </div>
          )}
        </div>
        </div>
      </div>
    </div>
  )
}

export function TeamPage({ memberType }: { memberType: InstructorType }) {
  const { t, i18n } = useTranslation('common')
  const { memberId } = useParams<{ memberId?: string }>()
  const navigate = useNavigate()

  const basePath = memberType === 'INSTRUCTOR' ? '/team/instruktorzy' : '/team/zawodnicy'
  const [searchParams, setSearchParams] = useSearchParams()

  // The content language lives in the URL (?lang=...), so it SURVIVES the page remount
  // that Layout forces on every path change (`key={location.pathname}`).
  // It used to be local useState — opening a member (path change) remounted the page
  // and reset the language choice to the global one, so the modal tried to show a record
  // in the wrong language (the id is language-specific) and nothing was displayed.
  const langParam = searchParams.get('lang')
  const contentLanguage =
    langParam === 'pl' || langParam === 'en' || langParam === 'es'
      ? langParam
      : getDefaultCourseContentLanguage(i18n.language)

  const setContentLanguage = useCallback(
    (code: string) =>
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev)
          next.set('lang', code)
          return next
        },
        { replace: true }
      ),
    [setSearchParams]
  )

  // Routes keep the chosen language in the query so it survives remounts/navigation.
  const memberUrl = useCallback(
    (id: string) => `${basePath}/${id}?lang=${contentLanguage}`,
    [basePath, contentLanguage],
  )
  const listUrl = `${basePath}?lang=${contentLanguage}`

  // The global language switcher also updates the team content.
  useEffect(() => {
    const handler = (lng: string) => setContentLanguage(getDefaultCourseContentLanguage(lng))
    i18n.on('languageChanged', handler)
    return () => { i18n.off('languageChanged', handler) }
  }, [i18n, setContentLanguage])

  const { data: allMembers, isLoading, isFetching, error } = useQuery({
    queryKey: ['instructors', contentLanguage],
    queryFn: () => instructorApi.getAll(contentLanguage),
  })

  const selected = memberId && allMembers
    ? (allMembers.find(m => m.id === memberId) ?? null)
    : null

  // Changing the content language with a member OPEN (e.g. via the global switcher)
  // switches them to that language. Each language version is a separate record with a
  // different id, so we map via translationGroupId to the counterpart in the new language
  // (like Courses/News).
  const lastOpenedRef = useRef<InstructorPublic | null>(null)
  useEffect(() => {
    if (selected) lastOpenedRef.current = selected
  }, [selected])

  const prevLangRef = useRef(contentLanguage)
  useEffect(() => {
    if (prevLangRef.current === contentLanguage) return
    if (!allMembers) return // wait for the list in the new language before syncing
    prevLangRef.current = contentLanguage
    if (!memberId) return // no open modal — nothing to sync
    const prev = lastOpenedRef.current
    const target = prev
      ? allMembers.find(m => m.translationGroupId === prev.translationGroupId)
      : undefined
    navigate(target ? memberUrl(target.id) : listUrl, { replace: true })
  }, [contentLanguage, allMembers, memberId, memberUrl, listUrl, navigate])

  const title = memberType === 'INSTRUCTOR' ? t('team.instructors') : t('team.competitors')
  const certificationsLabel = memberType === 'INSTRUCTOR' ? t('team.certifications') : t('team.achievements')
  const aboutLabel = t('team.about')
  const metaDescription = memberType === 'INSTRUCTOR' ? t('team.instructorsMetaDescription') : t('team.competitorsMetaDescription')

  const openModal = (m: InstructorPublic) => {
    navigate(memberUrl(m.id))
  }

  const closeModal = () => {
    navigate(listUrl)
  }

  if (isLoading) {
    return (
      <div className="container mx-auto px-4 py-8">
        <h1 className="text-3xl font-bold text-surface-100 mb-8">{title}</h1>
        <TileSkeleton count={8} />
      </div>
    )
  }

  if (error) {
    return (
      <div className="container mx-auto px-4 py-8">
        <QueryError error={error} />
      </div>
    )
  }

  const members = (allMembers ?? []).filter((m) => m.memberType === memberType)

  return (
    <>
      {/* One head at a time: Helmet keeps alternates from every instance, so a member's page
          rendered under the list's head would carry the list's hreflang links too. The member's
          translations are named in the sitemap, which is enough for Google. */}
      {selected ? (
        <PageHead
          title={`${selected.firstName} ${selected.lastName}`.trim()}
          description={metaDescription}
          path={`${basePath}/${selected.id}`}
          ogImage={selected.photoUrl ?? undefined}
          record={{ language: selected.language }}
        />
      ) : (
        <PageHead title={title} description={metaDescription} path={basePath} multilingual />
      )}
      <div className="container mx-auto px-4 py-8">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
          <h1 className="text-3xl font-bold text-surface-100">{title}</h1>
          <div className="flex items-center gap-1 bg-surface-800 border border-surface-700 rounded-lg p-1">
            {COURSE_CONTENT_LANGUAGES.map((lang) => (
              <button
                key={lang.code}
                onClick={() => setContentLanguage(lang.code)}
                className={clsx(
                  'px-3 py-1.5 rounded-md text-sm font-medium transition-all duration-150 active:scale-95',
                  contentLanguage === lang.code
                    ? 'bg-primary-500 text-white'
                    : 'text-surface-400 hover:text-surface-100 hover:bg-surface-700'
                )}
              >
                {lang.label}
              </button>
            ))}
          </div>
        </div>

        {members.length === 0 ? (
          <div className="text-center text-surface-400">{t('team.noMembers')}</div>
        ) : (
          <div className={clsx('grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 transition-opacity duration-150', isFetching && 'opacity-60')}>
            {members.map((m) => (
              <div key={m.id} className="scroll-reveal">
                <MemberTile member={m} onClick={() => openModal(m)} />
              </div>
            ))}
          </div>
        )}
      </div>

      {selected && (
        <MemberModal
          member={selected}
          certificationsLabel={certificationsLabel}
          aboutLabel={aboutLabel}
          onClose={closeModal}
        />
      )}
    </>
  )
}
