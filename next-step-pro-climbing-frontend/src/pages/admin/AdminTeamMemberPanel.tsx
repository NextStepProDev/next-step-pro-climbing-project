import { useState, useEffect, useRef, useCallback } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { User, Upload, Trash2, Plus, Library, Images, X, ChevronUp, ChevronDown, Copy } from 'lucide-react'
import clsx from 'clsx'
import { adminInstructorApi } from '../../api/client'
import type { InstructorAdmin, InstructorType, CreateInstructorRequest, UpdateInstructorRequest } from '../../types'
import { Button } from '../../components/ui/Button'
import { Modal } from '../../components/ui/Modal'
import { ConfirmModal } from '../../components/ui/ConfirmModal'
import { FileUpload } from '../../components/ui/FileUpload'
import { LoadingSpinner } from '../../components/ui/LoadingSpinner'
import { QueryError } from '../../components/ui/QueryError'
import { FocalPointEditor } from '../../components/ui/FocalPointEditor'
import { MediaPickerModal } from '../../components/ui/MediaPickerModal'
import { GalleryPickerModal } from '../../components/ui/GalleryPickerModal'
import { BioBlockEditor } from '../../components/ui/BioBlockEditor'
import { deserializeBio, serializeBio } from '../../components/ui/bioBlocks'
import { getErrorMessage } from '../../utils/errors'
import type { BioBlock } from '../../components/ui/bioBlocks'
import { COURSE_CONTENT_LANGUAGES } from '../../constants/courseLanguages'

function CertificationsEditor({
  items,
  onChange,
  addLabel,
}: {
  items: string[]
  onChange: (items: string[]) => void
  addLabel: string
}) {
  const update = (idx: number, val: string) => {
    const next = [...items]; next[idx] = val; onChange(next)
  }
  const remove = (idx: number) => onChange(items.filter((_, i) => i !== idx))
  const add = () => onChange([...items, ''])

  return (
    <div className="space-y-2">
      {items.map((item, idx) => (
        <div key={idx} className="flex items-center gap-2">
          <span className="text-primary-400 text-base shrink-0 select-none">•</span>
          <input
            type="text"
            value={item}
            onChange={(e) => update(idx, e.target.value)}
            className="flex-1 px-3 py-1.5 bg-surface-700 border border-surface-600 rounded-lg text-surface-100 text-sm focus:ring-2 focus:ring-primary-500 focus:border-transparent"
          />
          <button type="button" onClick={() => remove(idx)} className="p-1 text-surface-500 hover:text-rose-400 transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>
      ))}
      <button type="button" onClick={add}
        className="flex items-center gap-1.5 text-sm text-primary-400 hover:text-primary-300 transition-colors mt-1">
        <Plus className="w-3.5 h-3.5" />{addLabel}
      </button>
    </div>
  )
}

function LanguageBadge({ language }: { language: string }) {
  return (
    <span
      className={clsx(
        'text-xs px-2 py-0.5 rounded-full font-medium',
        language === 'pl' && 'bg-blue-900/40 text-blue-400',
        language === 'en' && 'bg-green-900/40 text-green-400',
        language === 'es' && 'bg-purple-900/40 text-purple-400',
      )}
    >
      {language.toUpperCase()}
    </span>
  )
}

const LANG_ORDER = COURSE_CONTENT_LANGUAGES.map((l) => l.code)

interface Props { memberType: InstructorType }

export function AdminTeamMemberPanel({ memberType }: Props) {
  const { t } = useTranslation('admin')
  const isInstructor = memberType === 'INSTRUCTOR'
  // Whole phrases per kind, never "Dodaj" + a noun: word order and case differ between languages.
  const kind = isInstructor ? 'instructor' : 'athlete'
  const certLabel = t(`teamAdmin.${kind}.certs`)
  const certAddLabel = t(`teamAdmin.${kind}.addCert`)
  const headerTitle = t(`teamAdmin.${kind}.title`)

  const queryClient = useQueryClient()
  const [createModalOpen, setCreateModalOpen] = useState(false)
  const [editModalOpen, setEditModalOpen] = useState(false)
  const [uploadPhotoModalOpen, setUploadPhotoModalOpen] = useState(false)
  const [deleteGroupMembers, setDeleteGroupMembers] = useState<string[] | null>(null)
  const [selectedMember, setSelectedMember] = useState<InstructorAdmin | null>(null)
  const [photoPreview, setPhotoPreview] = useState<string | null>(null)
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [focalPoint, setFocalPoint] = useState({ x: 0.5, y: 0.5 })

  const [createBioBlocks, setCreateBioBlocks] = useState<BioBlock[]>([])
  const [editBioBlocks, setEditBioBlocks] = useState<BioBlock[]>([])
  const [createCerts, setCreateCerts] = useState<string[]>([])
  const [editCerts, setEditCerts] = useState<string[]>([])
  const [create8aUrl, setCreate8aUrl] = useState('')
  const [edit8aUrl, setEdit8aUrl] = useState('')

  const [badgePickerOpen, setBadgePickerOpen] = useState(false)
  const [badgeTargetId, setBadgeTargetId] = useState<string | null>(null)
  const [photoGalleryOpen, setPhotoGalleryOpen] = useState(false)
  const [deleteSingleConfirm, setDeleteSingleConfirm] = useState(false)
  // In-app confirmation rather than window.confirm: that one was hard-coded Polish and blocks the
  // page (and the browser automation used to verify it).
  const [confirmDeletePhoto, setConfirmDeletePhoto] = useState(false)
  const [showCreateExitConfirm, setShowCreateExitConfirm] = useState(false)
  const [showEditExitConfirm, setShowEditExitConfirm] = useState(false)
  const [showSyncMediaModal, setShowSyncMediaModal] = useState(false)
  const [pendingMediaAction, setPendingMediaAction] = useState<
    | { type: 'uploadPhoto'; id: string; file: File }
    | { type: 'deletePhoto'; id: string }
    | { type: 'setBadge'; id: string; badgeUrl: string }
    | { type: 'deleteBadge'; id: string }
    | { type: 'setPhotoUrl'; id: string; photoUrl: string | null }
    | null
  >(null)
  const editFormRef = useRef<HTMLFormElement>(null)
  // Controlled so the edit form's dirtiness can be derived during render
  // (drives the "Zapisz" disabled state).
  const [editFirstName, setEditFirstName] = useState('')
  const [editLastName, setEditLastName] = useState('')
  const [editActive, setEditActive] = useState(false)

  const isCreateDirty = useCallback(() => {
    if (!createModalOpen) return false
    const form = document.querySelector<HTMLFormElement>('[data-form="create-member"]')
    if (!form) return false
    const firstName = (form.elements.namedItem('firstName') as HTMLInputElement)?.value ?? ''
    const lastName = (form.elements.namedItem('lastName') as HTMLInputElement)?.value ?? ''
    return firstName.trim() !== '' || lastName.trim() !== '' ||
      createBioBlocks.length > 0 || createCerts.some(c => c.trim() !== '') || create8aUrl.trim() !== ''
  }, [createModalOpen, createBioBlocks, createCerts, create8aUrl])

  const isEditDirty = useCallback(() => {
    if (!selectedMember || !editModalOpen) return false
    const origBio = deserializeBio(selectedMember.bio ?? '')
    const origCerts = selectedMember.certifications ? selectedMember.certifications.split('\n').filter(Boolean) : []
    const bioChanged = serializeBio(editBioBlocks) !== serializeBio(origBio)
    const certsChanged = editCerts.filter(Boolean).join('\n') !== origCerts.join('\n')
    const focalChanged = selectedMember.photoUrl != null &&
      (focalPoint.x !== (selectedMember.focalPointX ?? 0.5) || focalPoint.y !== (selectedMember.focalPointY ?? 0.5))
    return editFirstName !== selectedMember.firstName ||
      editLastName !== selectedMember.lastName ||
      editActive !== selectedMember.active ||
      bioChanged || certsChanged || focalChanged ||
      edit8aUrl.trim() !== (selectedMember.profile8aUrl ?? '')
  }, [selectedMember, editModalOpen, editFirstName, editLastName, editActive, editBioBlocks, editCerts, edit8aUrl, focalPoint])

  const handleCreateClose = useCallback(() => {
    if (isCreateDirty()) {
      setShowCreateExitConfirm(true)
    } else {
      setCreateModalOpen(false)
    }
  }, [isCreateDirty])

  const handleEditClose = useCallback(() => {
    if (isEditDirty()) {
      setShowEditExitConfirm(true)
    } else {
      setEditModalOpen(false)
      setSelectedMember(null)
    }
  }, [isEditDirty])

  const handleEditSaveAndClose = useCallback(() => {
    editFormRef.current?.requestSubmit()
  }, [])

  const { data: allMembers, isLoading, error } = useQuery({
    queryKey: ['admin', 'instructors'],
    queryFn: adminInstructorApi.getAll,
  })

  const membersOfType = (allMembers ?? []).filter((m) => m.memberType === memberType)

  const groups = (() => {
    const map = new Map<string, InstructorAdmin[]>()
    for (const member of membersOfType) {
      const group = map.get(member.translationGroupId) ?? []
      group.push(member)
      map.set(member.translationGroupId, group)
    }
    return [...map.entries()]
      .sort((a, b) => {
        const orderA = Math.min(...a[1].map(m => m.displayOrder))
        const orderB = Math.min(...b[1].map(m => m.displayOrder))
        return orderA - orderB
      })
      .map(([groupId, groupMembers]) => ({ groupId, members: groupMembers }))
  })()

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ['admin', 'instructors'] })
    queryClient.invalidateQueries({ queryKey: ['instructors'] })
  }

  /**
   * After a photo or badge change the open editor takes over just those fields. ⚠️ Never clear
   * `selectedMember` for it: the edit form hangs off it, and everything typed there went with it.
   */
  const refreshMedia = async (id: string) => {
    invalidateAll()
    const members = await queryClient.fetchQuery({
      queryKey: ['admin', 'instructors'],
      queryFn: adminInstructorApi.getAll,
      staleTime: 0,
    }).catch(() => null)
    const fresh = members?.find((m) => m.id === id)
    if (!fresh) return
    const { photoUrl, badgeUrl, focalPointX, focalPointY } = fresh
    setSelectedMember((current) =>
      current?.id === id ? { ...current, photoUrl, badgeUrl, focalPointX, focalPointY } : current)
    return fresh
  }

  /** The framing belongs to a photo, so a new photo brings its own. */
  const refreshPhoto = async (id: string) => {
    const fresh = await refreshMedia(id)
    if (fresh) setFocalPoint({ x: fresh.focalPointX ?? 0.5, y: fresh.focalPointY ?? 0.5 })
  }

  const closePhotoModal = () => {
    setUploadPhotoModalOpen(false)
    setPhotoPreview(null)
    setSelectedFile(null)
  }

  const createMutation = useMutation({
    mutationFn: adminInstructorApi.create,
    onSuccess: () => {
      invalidateAll()
      setCreateModalOpen(false)
      setCreateBioBlocks([])
      setCreateCerts([])
    },
  })

  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: UpdateInstructorRequest }) =>
      adminInstructorApi.update(id, data),
    onSuccess: () => {
      invalidateAll()
      setEditModalOpen(false)
      setSelectedMember(null)
    },
  })

  const deleteGroupMutation = useMutation({
    mutationFn: async (memberIds: string[]) => {
      for (const id of memberIds) {
        await adminInstructorApi.delete(id)
      }
    },
    onSuccess: () => setDeleteGroupMembers(null),
    // Settled, not success: the versions are deleted one by one, so a failure half-way has already
    // removed some of them — and the list kept showing those as present.
    onSettled: () => invalidateAll(),
  })

  const deleteSingleMutation = useMutation({
    mutationFn: adminInstructorApi.delete,
    onSuccess: () => {
      invalidateAll()
      setDeleteSingleConfirm(false)
      setEditModalOpen(false)
      setSelectedMember(null)
    },
  })

  const uploadPhotoMutation = useMutation({
    mutationFn: ({ id, file }: { id: string; file: File }) => adminInstructorApi.uploadPhoto(id, file),
    onSuccess: (_result, { id }) => {
      closePhotoModal()
      void refreshPhoto(id)
    },
  })

  const deletePhotoMutation = useMutation({
    mutationFn: adminInstructorApi.deletePhoto,
    onSuccess: (_result, id) => { void refreshPhoto(id) },
  })

  const setBadgeMutation = useMutation({
    mutationFn: ({ id, badgeUrl }: { id: string; badgeUrl: string }) => adminInstructorApi.setBadge(id, badgeUrl),
    onSuccess: (_result, { id }) => { void refreshMedia(id) },
  })

  const deleteBadgeMutation = useMutation({
    mutationFn: adminInstructorApi.deleteBadge,
    onSuccess: (_result, id) => { void refreshMedia(id) },
  })

  const moveUpMutation = useMutation({
    mutationFn: adminInstructorApi.moveUp,
    onSuccess: (updated) => { queryClient.setQueryData(['admin', 'instructors'], updated) },
  })

  const moveDownMutation = useMutation({
    mutationFn: adminInstructorApi.moveDown,
    onSuccess: (updated) => { queryClient.setQueryData(['admin', 'instructors'], updated) },
  })

  const setPhotoUrlMutation = useMutation({
    mutationFn: ({ id, photoUrl }: { id: string; photoUrl: string | null }) =>
      adminInstructorApi.setPhotoUrl(id, photoUrl),
    onSuccess: (_result, { id }) => {
      closePhotoModal()
      void refreshPhoto(id)
    },
  })

  const duplicateMutation = useMutation({
    mutationFn: ({ id, targetLanguage }: { id: string; targetLanguage: string }) =>
      adminInstructorApi.duplicateAsTranslation(id, targetLanguage),
    onSuccess: (newMember) => {
      invalidateAll()
      setEditModalOpen(false)
      setSelectedMember(null)
      setTimeout(() => {
        setSelectedMember(newMember)
        setEditFirstName(newMember.firstName)
        setEditLastName(newMember.lastName)
        setEditActive(newMember.active)
        setFocalPoint({ x: newMember.focalPointX ?? 0.5, y: newMember.focalPointY ?? 0.5 })
        setEditBioBlocks(deserializeBio(newMember.bio ?? ''))
        setEditCerts(newMember.certifications ? newMember.certifications.split('\n').filter(Boolean) : [])
        setEdit8aUrl(newMember.profile8aUrl ?? '')
        setEditModalOpen(true)
      }, 100)
    },
  })

  const duplicateFromListMutation = useMutation({
    mutationFn: ({ id, targetLanguage }: { id: string; targetLanguage: string }) =>
      adminInstructorApi.duplicateAsTranslation(id, targetLanguage),
    onSuccess: (newMember) => {
      invalidateAll()
      setSelectedMember(newMember)
      setEditFirstName(newMember.firstName)
      setEditLastName(newMember.lastName)
      setEditActive(newMember.active)
      setFocalPoint({ x: newMember.focalPointX ?? 0.5, y: newMember.focalPointY ?? 0.5 })
      setEditBioBlocks(deserializeBio(newMember.bio ?? ''))
      setEditCerts(newMember.certifications ? newMember.certifications.split('\n').filter(Boolean) : [])
      setEdit8aUrl(newMember.profile8aUrl ?? '')
      setEditModalOpen(true)
    },
  })

  const syncMediaMutation = useMutation({
    mutationFn: (id: string) => adminInstructorApi.syncMediaToTranslations(id),
    onSuccess: () => { invalidateAll() },
  })

  const hasSiblings = (memberId: string) => {
    const member = (allMembers ?? []).find(m => m.id === memberId)
    if (!member) return false
    return (allMembers ?? []).some(m => m.translationGroupId === member.translationGroupId && m.id !== memberId)
  }

  const executePendingAction = async (action: NonNullable<typeof pendingMediaAction>, sync: boolean) => {
    switch (action.type) {
      case 'uploadPhoto':
        await uploadPhotoMutation.mutateAsync({ id: action.id, file: action.file })
        break
      case 'deletePhoto':
        await deletePhotoMutation.mutateAsync(action.id)
        break
      case 'setBadge':
        await setBadgeMutation.mutateAsync({ id: action.id, badgeUrl: action.badgeUrl })
        break
      case 'deleteBadge':
        await deleteBadgeMutation.mutateAsync(action.id)
        break
      case 'setPhotoUrl':
        await setPhotoUrlMutation.mutateAsync({ id: action.id, photoUrl: action.photoUrl })
        break
    }
    if (sync) {
      await syncMediaMutation.mutateAsync(action.id)
    }
  }

  const requestMediaAction = (action: NonNullable<typeof pendingMediaAction>) => {
    if (hasSiblings(action.id)) {
      setPendingMediaAction(action)
      setShowSyncMediaModal(true)
    } else {
      // The failure is already reported by the global MutationCache toast; without a catch it
      // also surfaced as an unhandled promise rejection.
      executePendingAction(action, false).catch(() => {})
    }
  }

  const handleCreate = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const formData = new FormData(e.currentTarget)
    const data: CreateInstructorRequest = {
      firstName: formData.get('firstName') as string,
      lastName: formData.get('lastName') as string,
      bio: serializeBio(createBioBlocks) || undefined,
      certifications: createCerts.filter(Boolean).join('\n') || undefined,
      memberType,
      profile8aUrl: create8aUrl.trim() || undefined,
      language: 'pl',
    }
    createMutation.mutate(data)
  }

  const handleUpdate = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (!selectedMember) return
    const data: UpdateInstructorRequest = {
      firstName: editFirstName,
      lastName: editLastName,
      // Always sent on edit, "" included: the server reads blank as "clear" and null as "leave",
      // so `|| undefined` made an emptied bio impossible to save.
      bio: serializeBio(editBioBlocks),
      certifications: editCerts.filter(Boolean).join('\n'),
      active: editActive,
      profile8aUrl: edit8aUrl.trim(),
      ...(selectedMember.photoUrl ? { focalPointX: focalPoint.x, focalPointY: focalPoint.y } : {}),
    }
    updateMutation.mutate({ id: selectedMember.id, data })
  }

  const handleFileSelect = (files: File[]) => {
    const file = files[0]
    if (!file) return
    setSelectedFile(file)
    setPhotoPreview(URL.createObjectURL(file))
  }

  useEffect(() => {
    return () => { if (photoPreview) URL.revokeObjectURL(photoPreview) }
  }, [photoPreview])

  const existingLanguages = selectedMember
    ? (allMembers ?? [])
        .filter(m => m.translationGroupId === selectedMember.translationGroupId)
        .map(m => m.language)
    : []
  const availableTargetLanguages = COURSE_CONTENT_LANGUAGES.filter(
    lang => !existingLanguages.includes(lang.code)
  )

  const inputCls = 'w-full px-3 py-2 bg-surface-700 border border-surface-600 rounded-lg text-surface-100 focus:ring-2 focus:ring-primary-500 focus:border-transparent'

  if (isLoading) return <div className="flex items-center justify-center py-12"><LoadingSpinner /></div>
  if (error) return <QueryError error={error} />

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <h2 className="text-2xl font-bold text-surface-100">{headerTitle}</h2>
        <Button onClick={() => { setCreateBioBlocks([]); setCreateCerts([]); setCreate8aUrl(''); setCreateModalOpen(true) }}>
          <Plus className="h-4 w-4 mr-2" />
          {t(`teamAdmin.${kind}.add`)}
        </Button>
      </div>

      {/* List */}
      {groups.length === 0 ? (
        <div className="text-center py-12 text-surface-400">
          {t(`teamAdmin.${kind}.empty`)}
        </div>
      ) : (
        <div className="space-y-3">
          {groups.map(({ groupId, members: groupMembers }, groupIndex) => {
            const langMap = new Map(groupMembers.map(m => [m.language, m]))
            const displayMember = langMap.get('pl') ?? langMap.get('en') ?? langMap.get('es') ?? groupMembers[0]
            const firstExisting = groupMembers[0]
            const moveMemberId = displayMember.id

            return (
              <div key={groupId} className="flex items-center gap-4 bg-surface-800 border border-surface-700 rounded-lg p-4">
                {/* Photo */}
                <div className="flex-shrink-0 relative">
                  {displayMember.photoUrl ? (
                    <img src={displayMember.photoUrl} alt={displayMember.firstName}
                      className="w-14 h-14 rounded-full object-cover border-2 border-primary-500/20"
                      style={displayMember.focalPointX != null ? { objectPosition: `${displayMember.focalPointX * 100}% ${(displayMember.focalPointY ?? 0.5) * 100}%` } : undefined} />
                  ) : (
                    <div className="w-14 h-14 rounded-full bg-surface-700 border-2 border-surface-600 flex items-center justify-center">
                      <User className="h-7 w-7 text-surface-400" />
                    </div>
                  )}
                  {isInstructor && displayMember.badgeUrl && (
                    <img src={displayMember.badgeUrl} alt={t('teamAdmin.badgeAlt')} className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full object-contain drop-shadow" />
                  )}
                </div>

                {/* Info */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <span className={clsx('text-xs px-2 py-0.5 rounded-full', displayMember.active ? 'bg-green-900/40 text-green-400' : 'bg-rose-900/40 text-rose-400')}>
                      {displayMember.active ? t('teamAdmin.active') : t('teamAdmin.inactive')}
                    </span>
                  </div>
                  <p className="font-medium text-surface-100 truncate">{displayMember.firstName} {displayMember.lastName}</p>
                  <div className="flex items-center gap-1.5 mt-1">
                    {LANG_ORDER.map((lang) => {
                      const member = langMap.get(lang)
                      if (member) {
                        return (
                          <button
                            key={lang}
                            onClick={() => {
                              setSelectedMember(member)
                              setEditFirstName(member.firstName)
                              setEditLastName(member.lastName)
                              setEditActive(member.active)
                              setFocalPoint({ x: member.focalPointX ?? 0.5, y: member.focalPointY ?? 0.5 })
                              setEditBioBlocks(deserializeBio(member.bio ?? ''))
                              setEditCerts(member.certifications ? member.certifications.split('\n').filter(Boolean) : [])
                              setEdit8aUrl(member.profile8aUrl ?? '')
                              setEditModalOpen(true)
                            }}
                            title={t('teamAdmin.editLanguage', { lang: lang.toUpperCase() })}
                            className={clsx(
                              'text-[10px] font-bold uppercase px-2 py-0.5 rounded border cursor-pointer transition-colors',
                              lang === 'pl' && 'bg-blue-900/40 text-blue-400 border-blue-700 hover:bg-blue-900/60',
                              lang === 'en' && 'bg-green-900/40 text-green-400 border-green-700 hover:bg-green-900/60',
                              lang === 'es' && 'bg-purple-900/40 text-purple-400 border-purple-700 hover:bg-purple-900/60',
                            )}
                          >
                            {lang}
                          </button>
                        )
                      }
                      return (
                        <button
                          key={lang}
                          onClick={() => duplicateFromListMutation.mutate({ id: firstExisting.id, targetLanguage: lang })}
                          disabled={duplicateFromListMutation.isPending}
                          title={t('team.createTranslation', { lang: lang.toUpperCase() })}
                          className={clsx(
                            'text-[10px] font-bold uppercase px-2 py-0.5 rounded border border-dashed cursor-pointer transition-colors',
                            'border-surface-500 text-surface-400 hover:border-surface-300 hover:text-surface-200',
                            duplicateFromListMutation.isPending && 'opacity-50 cursor-wait',
                          )}
                        >
                          +{lang}
                        </button>
                      )
                    })}
                  </div>
                </div>

                {/* Actions */}
                <div className="flex items-center gap-1 flex-shrink-0">
                  <button onClick={() => moveUpMutation.mutate(moveMemberId)}
                    disabled={groupIndex === 0 || moveUpMutation.isPending || moveDownMutation.isPending}
                    className="p-2 text-surface-400 hover:text-surface-100 transition-colors disabled:opacity-30 disabled:cursor-not-allowed">
                    <ChevronUp className="h-4 w-4" />
                  </button>
                  <button onClick={() => moveDownMutation.mutate(moveMemberId)}
                    disabled={groupIndex === groups.length - 1 || moveUpMutation.isPending || moveDownMutation.isPending}
                    className="p-2 text-surface-400 hover:text-surface-100 transition-colors disabled:opacity-30 disabled:cursor-not-allowed">
                    <ChevronDown className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => setDeleteGroupMembers(groupMembers.map(m => m.id))}
                    title={t('teamAdmin.remove')}
                    className="p-2 text-surface-400 hover:text-red-400 transition-colors">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* ── Create Modal ── */}
      <Modal isOpen={createModalOpen} onClose={handleCreateClose} title={t(`teamAdmin.${kind}.add`)} size="lg">
        <form onSubmit={handleCreate} data-form="create-member" className="space-y-4">
          <div>
            <label htmlFor="team-member-create-first-name" className="block text-sm font-medium text-surface-200 mb-1">{t('teamAdmin.firstName')}</label>
            <input id="team-member-create-first-name" type="text" name="firstName" required maxLength={100} className={inputCls} />
          </div>
          <div>
            <label htmlFor="team-member-create-last-name" className="block text-sm font-medium text-surface-200 mb-1">{t('teamAdmin.lastName')}</label>
            <input id="team-member-create-last-name" type="text" name="lastName" required maxLength={100} className={inputCls} />
          </div>
          <div>
            <span className="block text-sm font-medium text-surface-200 mb-2">{certLabel}</span>
            <CertificationsEditor items={createCerts} onChange={setCreateCerts} addLabel={certAddLabel} />
          </div>
          <div>
            <label htmlFor="team-member-create-profile8a" className="block text-sm font-medium text-surface-200 mb-1">{t('teamAdmin.profile8a')}</label>
            <input
              id="team-member-create-profile8a"
              type="url"
              value={create8aUrl}
              onChange={(e) => setCreate8aUrl(e.target.value)}
              placeholder="https://www.8a.nu/user/..."
              className={inputCls}
            />
          </div>
          <div>
            <span className="block text-sm font-medium text-surface-200 mb-2">{t('teamAdmin.bio')}</span>
            <BioBlockEditor blocks={createBioBlocks} onChange={setCreateBioBlocks} />
          </div>
          <div className="flex items-center gap-2 text-sm text-surface-400">
            <span>{t('team.language')}:</span>
            <LanguageBadge language="pl" />
          </div>
          <div className="flex gap-2 justify-end">
            <Button type="button" variant="ghost" onClick={handleCreateClose}>{t('teamAdmin.cancel')}</Button>
            <Button type="submit" loading={createMutation.isPending}>{t('teamAdmin.add')}</Button>
          </div>
          {createMutation.error && <div className="text-rose-400 text-sm">{getErrorMessage(createMutation.error)}</div>}
        </form>
      </Modal>

      {/* ── Edit Modal ── */}
      {selectedMember && (
        <Modal isOpen={editModalOpen} onClose={handleEditClose} title={t(`teamAdmin.${kind}.edit`)} size="lg">
          <form ref={editFormRef} onSubmit={handleUpdate} className="space-y-4">
            {/* Language badge + duplication */}
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-sm text-surface-400">{t('team.language')}:</span>
                <LanguageBadge language={selectedMember.language} />
              </div>
            </div>

            {/* Duplicate as translation */}
            <div className="bg-surface-700/50 rounded-lg p-3 space-y-2">
              <h4 className="text-sm font-medium text-surface-300 flex items-center gap-1.5">
                <Copy className="w-3.5 h-3.5" />
                {t('team.duplicateAsTranslation')}
              </h4>
              {availableTargetLanguages.length === 0 ? (
                <p className="text-xs text-surface-500">{t('team.translationExists')}</p>
              ) : (
                <div className="flex gap-2">
                  {availableTargetLanguages.map((lang) => (
                    <Button key={lang.code} variant="secondary" size="sm"
                      loading={duplicateMutation.isPending}
                      onClick={() => duplicateMutation.mutate({ id: selectedMember.id, targetLanguage: lang.code })}>
                      {lang.label}
                    </Button>
                  ))}
                </div>
              )}
              {duplicateMutation.error && <div className="text-rose-400 text-xs">{getErrorMessage(duplicateMutation.error)}</div>}
            </div>

            {/* Photo */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="block text-sm font-medium text-surface-200">{t('teamAdmin.profilePhoto')}</span>
                <Button type="button" variant="ghost" size="sm"
                  onClick={() => { setUploadPhotoModalOpen(true) }}>
                  <Upload className="w-3.5 h-3.5 mr-1" /> {t('teamAdmin.changePhoto')}
                </Button>
              </div>
              {selectedMember.photoUrl ? (
                <div className="space-y-3">
                  <div className="flex items-center gap-3">
                    <img src={selectedMember.photoUrl} alt={selectedMember.firstName}
                      className="w-16 h-16 rounded-full object-cover border-2 border-primary-500/20 shrink-0"
                      style={selectedMember.focalPointX != null ? { objectPosition: `${selectedMember.focalPointX * 100}% ${(selectedMember.focalPointY ?? 0.5) * 100}%` } : undefined} />
                    <div className="flex flex-col gap-1">
                      <span className="text-xs text-surface-400">{t('teamAdmin.previewHint')}</span>
                      <button type="button" onClick={() => setConfirmDeletePhoto(true)}
                        className="text-xs text-rose-400 hover:text-rose-300 text-left transition-colors">
                        {t('teamAdmin.deletePhoto')}
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-surface-400">{t('teamAdmin.crop')}</span>
                    <button type="button" onClick={() => setFocalPoint({ x: 0.5, y: 0.5 })}
                      className="text-xs text-primary-400 hover:text-primary-300 transition-colors">{t('teamAdmin.reset')}</button>
                  </div>
                  <FocalPointEditor imageUrl={selectedMember.photoUrl} value={focalPoint} onChange={setFocalPoint} aspectRatio="1/1" className="max-h-[50vh]" />
                </div>
              ) : (
                <div className="flex items-center gap-3 py-2">
                  <div className="w-16 h-16 rounded-full bg-surface-700 border-2 border-surface-600 flex items-center justify-center shrink-0">
                    <User className="h-8 w-8 text-surface-400" />
                  </div>
                  <span className="text-sm text-surface-400">{t('teamAdmin.noPhoto')}</span>
                </div>
              )}
            </div>

            {isInstructor && (
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="block text-sm font-medium text-surface-200">{t('teamAdmin.badge')}</span>
                </div>
                <div className="flex items-center gap-3">
                  {selectedMember.badgeUrl && (
                    <img src={selectedMember.badgeUrl} alt={t('teamAdmin.badgeAlt')} className="w-10 h-10 rounded-full object-contain" />
                  )}
                  <Button type="button" variant="ghost" size="sm"
                    onClick={() => { setBadgeTargetId(selectedMember.id); setBadgePickerOpen(true) }}>
                    <Library className="w-3.5 h-3.5 mr-1" /> {t('site.pickFromLibrary')}
                  </Button>
                  {selectedMember.badgeUrl && (
                    <Button type="button" variant="ghost" size="sm"
                      onClick={() => requestMediaAction({ type: 'deleteBadge', id: selectedMember.id })}
                      loading={deleteBadgeMutation.isPending}>
                      <Trash2 className="w-3.5 h-3.5 text-rose-400 mr-1" /> {t('teamAdmin.remove')}
                    </Button>
                  )}
                </div>
              </div>
            )}

            <div>
              <label htmlFor="team-member-edit-first-name" className="block text-sm font-medium text-surface-200 mb-1">{t('teamAdmin.firstName')}</label>
              <input id="team-member-edit-first-name" type="text" name="firstName" value={editFirstName} onChange={(e) => setEditFirstName(e.target.value)} required maxLength={100} className={inputCls} />
            </div>
            <div>
              <label htmlFor="team-member-edit-last-name" className="block text-sm font-medium text-surface-200 mb-1">{t('teamAdmin.lastName')}</label>
              <input id="team-member-edit-last-name" type="text" name="lastName" value={editLastName} onChange={(e) => setEditLastName(e.target.value)} required maxLength={100} className={inputCls} />
            </div>
            <div>
              <span className="block text-sm font-medium text-surface-200 mb-2">{certLabel}</span>
              <CertificationsEditor items={editCerts} onChange={setEditCerts} addLabel={certAddLabel} />
            </div>
            <div>
              <label htmlFor="team-member-edit-profile8a" className="block text-sm font-medium text-surface-200 mb-1">{t('teamAdmin.profile8a')}</label>
              <input
                id="team-member-edit-profile8a"
                type="url"
                value={edit8aUrl}
                onChange={(e) => setEdit8aUrl(e.target.value)}
                placeholder="https://www.8a.nu/user/..."
                className={inputCls}
              />
            </div>
            <div>
              <span className="block text-sm font-medium text-surface-200 mb-2">{t('teamAdmin.bio')}</span>
              <BioBlockEditor blocks={editBioBlocks} onChange={setEditBioBlocks} />
            </div>

            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" name="active" checked={editActive} onChange={(e) => setEditActive(e.target.checked)}
                className="w-4 h-4 rounded border-surface-600 bg-surface-700 text-primary-500 focus:ring-2 focus:ring-primary-500" />
              <span className="text-sm text-surface-200">{t('teamAdmin.activeLabel')}</span>
              <span className="text-xs text-surface-500">{t('editorUi.allLanguages')}</span>
            </label>

            {existingLanguages.length > 1 && (
              <div className="pt-4 border-t border-surface-600">
                <button
                  type="button"
                  onClick={() => setDeleteSingleConfirm(true)}
                  className="text-sm text-red-400 hover:text-red-300 transition-colors"
                >
                  {t('team.deleteSingleVersion', { lang: selectedMember.language.toUpperCase() })}
                </button>
              </div>
            )}

            <div className="flex gap-2 justify-end">
              <Button type="button" variant="ghost" onClick={handleEditClose}>{t('teamAdmin.cancel')}</Button>
              <Button type="submit" loading={updateMutation.isPending} disabled={!isEditDirty()}>{t('teamAdmin.save')}</Button>
            </div>
            {updateMutation.error && <div className="text-rose-400 text-sm">{getErrorMessage(updateMutation.error)}</div>}
          </form>
        </Modal>
      )}

      {/* ── Upload Photo Modal ── */}
      {selectedMember && (
        <Modal isOpen={uploadPhotoModalOpen}
          onClose={closePhotoModal}
          title={t('teamAdmin.uploadPhotoTitle')}>
          <div className="space-y-4">
            <FileUpload onFileSelect={handleFileSelect}
              onClear={() => { setPhotoPreview(null); setSelectedFile(null) }}
              previews={photoPreview ? [photoPreview] : []} />
            <div className="flex items-center gap-2">
              <span className="text-xs text-surface-400">{t('teamAdmin.orChoose')}</span>
              <Button type="button" variant="ghost" size="sm"
                onClick={() => { setPhotoGalleryOpen(true) }}>
                <Images className="w-4 h-4 mr-1" /> Z galerii
              </Button>
            </div>
            <div className="flex gap-2 justify-end">
              <Button type="button" variant="ghost" onClick={closePhotoModal}>{t('teamAdmin.cancel')}</Button>
              <Button onClick={() => { if (selectedMember && selectedFile) requestMediaAction({ type: 'uploadPhoto', id: selectedMember.id, file: selectedFile }) }}
                disabled={!selectedFile} loading={uploadPhotoMutation.isPending}>{t('teamAdmin.upload')}</Button>
            </div>
            {uploadPhotoMutation.error && <div className="text-rose-400 text-sm">{getErrorMessage(uploadPhotoMutation.error)}</div>}
          </div>
        </Modal>
      )}

      {/* Badge picker */}
      <MediaPickerModal isOpen={badgePickerOpen} onClose={() => setBadgePickerOpen(false)}
        onSelect={(asset) => {
          if (badgeTargetId) requestMediaAction({ type: 'setBadge', id: badgeTargetId, badgeUrl: asset.url })
          setBadgePickerOpen(false)
        }} />

      {/* Photo gallery picker */}
      <GalleryPickerModal isOpen={photoGalleryOpen} onClose={() => setPhotoGalleryOpen(false)}
        onSelect={(url) => {
          if (selectedMember) requestMediaAction({ type: 'setPhotoUrl', id: selectedMember.id, photoUrl: url })
          setPhotoGalleryOpen(false)
        }} />

      {/* Delete group confirm */}
      <ConfirmModal isOpen={!!deleteGroupMembers}
        onClose={() => setDeleteGroupMembers(null)}
        onConfirm={() => deleteGroupMembers && deleteGroupMutation.mutate(deleteGroupMembers)}
        title={t(`teamAdmin.${kind}.delete`)}
        message={t('team.deleteGroupConfirmMessage')}
        confirmText={t('teamAdmin.remove')} />

      <ConfirmModal isOpen={confirmDeletePhoto}
        onClose={() => setConfirmDeletePhoto(false)}
        onConfirm={() => {
          setConfirmDeletePhoto(false)
          if (selectedMember) requestMediaAction({ type: 'deletePhoto', id: selectedMember.id })
        }}
        title={t('team.deletePhotoConfirmTitle')}
        message={t('team.deletePhotoConfirmMessage')}
        variant="danger" />

      {/* Delete single language version confirm */}
      <ConfirmModal isOpen={deleteSingleConfirm}
        onClose={() => setDeleteSingleConfirm(false)}
        onConfirm={() => { if (selectedMember) deleteSingleMutation.mutate(selectedMember.id) }}
        title={t('team.deleteSingleConfirmTitle')}
        message={t('team.deleteSingleConfirmMessage', { lang: selectedMember?.language.toUpperCase(), name: `${selectedMember?.firstName} ${selectedMember?.lastName}` })}
        confirmText={t('team.deleteSingleConfirm')} />

      {/* Create exit confirm (no save option — new unsaved item should not be persisted) */}
      <ConfirmModal isOpen={showCreateExitConfirm}
        onClose={() => setShowCreateExitConfirm(false)}
        onConfirm={() => { setShowCreateExitConfirm(false); setCreateModalOpen(false); setCreateBioBlocks([]); setCreateCerts([]); setCreate8aUrl('') }}
        title={t('team.exitConfirmTitle')}
        message={t('team.exitConfirmMessage')}
        confirmText={t('team.exitConfirm')}
        variant="primary" />

      {/* Edit exit confirm (with save option) */}
      <ConfirmModal isOpen={showEditExitConfirm}
        onClose={() => setShowEditExitConfirm(false)}
        onConfirm={() => { setShowEditExitConfirm(false); setEditModalOpen(false); setSelectedMember(null) }}
        onSave={() => { setShowEditExitConfirm(false); handleEditSaveAndClose() }}
        title={t('team.exitConfirmTitle')}
        message={t('team.exitConfirmMessage')}
        confirmText={t('team.exitConfirm')}
        saveText={t('team.exitConfirmSave')}
        variant="primary" />

      {/* Sync media to translations */}
      <Modal isOpen={showSyncMediaModal} onClose={() => { setShowSyncMediaModal(false); setPendingMediaAction(null) }}
        title={t('team.syncMediaModalTitle')}>
        <p className="text-sm text-surface-300 mb-4">{t('team.syncMediaModalMessage')}</p>
        {syncMediaMutation.isError && (
          <p className="text-sm text-red-400 mb-4">{getErrorMessage(syncMediaMutation.error)}</p>
        )}
        <div className="flex gap-3 justify-end">
          <Button variant="ghost" size="sm"
            disabled={uploadPhotoMutation.isPending || deletePhotoMutation.isPending || setBadgeMutation.isPending || deleteBadgeMutation.isPending || setPhotoUrlMutation.isPending || syncMediaMutation.isPending}
            onClick={() => { setShowSyncMediaModal(false); setPendingMediaAction(null) }}>
            {t('team.syncMediaCancel')}
          </Button>
          <Button variant="secondary" size="sm"
            disabled={uploadPhotoMutation.isPending || deletePhotoMutation.isPending || setBadgeMutation.isPending || deleteBadgeMutation.isPending || setPhotoUrlMutation.isPending || syncMediaMutation.isPending}
            loading={!syncMediaMutation.isPending && (uploadPhotoMutation.isPending || deletePhotoMutation.isPending || setBadgeMutation.isPending || deleteBadgeMutation.isPending || setPhotoUrlMutation.isPending)}
            onClick={async () => {
              if (pendingMediaAction) {
                await executePendingAction(pendingMediaAction, false).catch(() => {})
              }
              setShowSyncMediaModal(false)
              setPendingMediaAction(null)
            }}>
            {t('team.syncMediaSkip')}
          </Button>
          <Button variant="primary" size="sm"
            onClick={async () => {
              if (pendingMediaAction) {
                await executePendingAction(pendingMediaAction, true).catch(() => {})
              }
              setShowSyncMediaModal(false)
              setPendingMediaAction(null)
            }}
            disabled={uploadPhotoMutation.isPending || deletePhotoMutation.isPending || setBadgeMutation.isPending || deleteBadgeMutation.isPending || setPhotoUrlMutation.isPending || syncMediaMutation.isPending}
            loading={syncMediaMutation.isPending || uploadPhotoMutation.isPending || deletePhotoMutation.isPending || setBadgeMutation.isPending || deleteBadgeMutation.isPending || setPhotoUrlMutation.isPending}>
            {t('team.syncMediaConfirm')}
          </Button>
        </div>
      </Modal>
    </div>
  )
}
