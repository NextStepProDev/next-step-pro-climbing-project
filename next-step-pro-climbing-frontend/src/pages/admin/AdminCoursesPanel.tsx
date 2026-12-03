import { useState } from 'react'
import { skipToken, useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Plus } from 'lucide-react'
import { adminCoursesApi } from '../../api/client'
import type { CourseAdmin, CreateCourseRequest } from '../../types'
import { Button } from '../../components/ui/Button'
import { ConfirmModal } from '../../components/ui/ConfirmModal'
import { LoadingSpinner } from '../../components/ui/LoadingSpinner'
import { QueryError } from '../../components/ui/QueryError'
import { TranslationGroupRow } from './courses/TranslationGroupRow'
import { CourseEditView } from './courses/CourseEditView'

type View = 'list' | 'edit'

/**
 * Courses in the CMS: the list of translation groups, and the editor of one language version
 * (`courses/CourseEditView`). The news panel is a near twin kept apart on purpose — see
 * docs/DUPLICATION.md before merging the two.
 */
export function AdminCoursesPanel() {
  const { t } = useTranslation('admin')
  const queryClient = useQueryClient()
  const [view, setView] = useState<View>('list')
  const [selectedCourseId, setSelectedCourseId] = useState<string | null>(null)

  const { data: courses, isLoading, error } = useQuery({
    queryKey: ['admin', 'courses'],
    queryFn: () => adminCoursesApi.getAll(),
  })

  const groups = (() => {
    const allCourses = courses ?? []
    const map = new Map<string, CourseAdmin[]>()
    for (const course of allCourses) {
      const group = map.get(course.translationGroupId) ?? []
      group.push(course)
      map.set(course.translationGroupId, group)
    }
    return [...map.entries()]
      .sort((a, b) => {
        const orderA = Math.min(...a[1].map(c => c.displayOrder))
        const orderB = Math.min(...b[1].map(c => c.displayOrder))
        return orderA - orderB
      })
      .map(([groupId, groupCourses]) => ({ groupId, courses: groupCourses }))
  })()

  const { data: detail, isLoading: detailLoading } = useQuery({
    queryKey: ['admin', 'courses', selectedCourseId],
    queryFn: selectedCourseId && view === 'edit' ? () => adminCoursesApi.getById(selectedCourseId) : skipToken,
    // Detail-by-id feeding the edit form: opening a different course must not
    // flash the previous one's content. Opt out of the global keepPreviousData.
    placeholderData: undefined,
  })

  const createMutation = useMutation({
    mutationFn: (data: CreateCourseRequest) => adminCoursesApi.create(data),
    onSuccess: (course) => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'courses'] })
      setSelectedCourseId(course.id)
      setView('edit')
    },
  })

  const deleteGroupMutation = useMutation({
    mutationFn: async (courseIds: string[]) => {
      for (const id of courseIds) {
        await adminCoursesApi.delete(id)
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'courses'] })
      setDeleteGroupCourses(null)
    },
  })

  const publishMutation = useMutation({
    mutationFn: (id: string) => adminCoursesApi.publish(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'courses'] }),
  })

  const unpublishMutation = useMutation({
    mutationFn: (id: string) => adminCoursesApi.unpublish(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'courses'] }),
  })

  const reorderMutation = useMutation({
    mutationFn: (orderedIds: string[]) => adminCoursesApi.reorder(orderedIds),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'courses'] }),
  })

  const duplicateFromListMutation = useMutation({
    mutationFn: ({ sourceId, targetLanguage }: { sourceId: string; targetLanguage: string }) =>
      adminCoursesApi.duplicateAsTranslation(sourceId, targetLanguage),
    onSuccess: (newDetail) => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'courses'] })
      setSelectedCourseId(newDetail.id)
      setView('edit')
    },
  })

  const [deleteGroupCourses, setDeleteGroupCourses] = useState<string[] | null>(null)

  const handleGroupMove = (groupIndex: number, direction: 'up' | 'down') => {
    const targetIndex = direction === 'up' ? groupIndex - 1 : groupIndex + 1
    if (targetIndex < 0 || targetIndex >= groups.length) return
    const reordered = [...groups]
    ;[reordered[groupIndex], reordered[targetIndex]] = [reordered[targetIndex], reordered[groupIndex]]
    const plCourseIds = reordered
      .map(g => g.courses.find(c => c.language === 'pl') ?? g.courses[0])
      .map(c => c.id)
    reorderMutation.mutate(plCourseIds)
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <LoadingSpinner />
      </div>
    )
  }

  if (error) {
    return <QueryError error={error} />
  }

  if (view === 'edit' && selectedCourseId) {
    if (detailLoading || !detail) {
      return (
        <div className="flex items-center justify-center py-12">
          <LoadingSpinner />
        </div>
      )
    }
    return (
      <CourseEditView
        key={detail.id}
        courseId={selectedCourseId}
        detail={detail}
        onBack={() => {
          setView('list')
          setSelectedCourseId(null)
        }}
        onNavigateToCourse={(id) => {
          setSelectedCourseId(id)
          setView('edit')
        }}
      />
    )
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h2 className="text-xl font-semibold text-surface-100">{t('courses.title')}</h2>
        <Button
          onClick={() => createMutation.mutate({ title: t('courses.newCourseDefaultTitle'), language: 'pl' })}
          disabled={createMutation.isPending}
        >
          <Plus className="h-4 w-4 mr-2" />
          {t('courses.addCourse')}
        </Button>
      </div>

      {groups.length === 0 ? (
        <div className="text-center text-surface-400 py-12">
          {t('courses.noCourses')}
        </div>
      ) : (
        <div className="space-y-3">
          {groups.map(({ groupId, courses: groupCourses }, groupIndex) => (
            <TranslationGroupRow
              key={groupId}
              groupCourses={groupCourses}
              isFirst={groupIndex === 0}
              isLast={groupIndex === groups.length - 1}
              moveDisabled={reorderMutation.isPending}
              onMoveUp={() => handleGroupMove(groupIndex, 'up')}
              onMoveDown={() => handleGroupMove(groupIndex, 'down')}
              onEdit={(courseId) => {
                setSelectedCourseId(courseId)
                setView('edit')
              }}
              onDelete={(courseIds) => setDeleteGroupCourses(courseIds)}
              onPublish={(id) => publishMutation.mutate(id)}
              onUnpublish={(id) => unpublishMutation.mutate(id)}
              onCreateTranslation={(sourceId, targetLang) =>
                duplicateFromListMutation.mutate({ sourceId, targetLanguage: targetLang })
              }
              isCreatingTranslation={duplicateFromListMutation.isPending}
            />
          ))}
        </div>
      )}

      <ConfirmModal
        isOpen={!!deleteGroupCourses}
        title={t('courses.deleteConfirmTitle')}
        message={t('courses.deleteGroupConfirmMessage')}
        confirmText={t('courses.delete')}
        onConfirm={() => deleteGroupCourses && deleteGroupMutation.mutate(deleteGroupCourses)}
        onClose={() => setDeleteGroupCourses(null)}
      />
    </div>
  )
}
