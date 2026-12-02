import { useState } from 'react'
import { skipToken, useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Plus } from 'lucide-react'
import { useToast } from '../../context/ToastContext'
import { adminNewsApi } from '../../api/client'
import type { NewsAdmin, CreateNewsRequest } from '../../types'
import { Button } from '../../components/ui/Button'
import { ConfirmModal } from '../../components/ui/ConfirmModal'
import { LoadingSpinner } from '../../components/ui/LoadingSpinner'
import { QueryError } from '../../components/ui/QueryError'
import { TranslationGroupRow } from './news/TranslationGroupRow'
import { ArticleEditView } from './news/ArticleEditView'

type View = 'list' | 'edit'

/**
 * News in the CMS: the list of translation groups, and the editor of one language version
 * (`news/ArticleEditView`). The courses panel is a near twin kept apart on purpose — see
 * docs/DUPLICATION.md before merging the two.
 */
export function AdminNewsPanel() {
  const { t } = useTranslation('admin')
  const { showToast } = useToast()
  const queryClient = useQueryClient()
  const [view, setView] = useState<View>('list')
  const [selectedNewsId, setSelectedNewsId] = useState<string | null>(null)

  const { data: articles, isLoading, error } = useQuery({
    queryKey: ['admin', 'news'],
    queryFn: () => adminNewsApi.getAll(0, 500),
  })

  // Group articles by translationGroupId
  const groups = (() => {
    const allArticles = articles?.content ?? []
    const map = new Map<string, NewsAdmin[]>()
    for (const article of allArticles) {
      const group = map.get(article.translationGroupId) ?? []
      group.push(article)
      map.set(article.translationGroupId, group)
    }
    return [...map.entries()]
      .sort((a, b) => {
        const dateA = a[1].reduce((max, art) => art.createdAt > max ? art.createdAt : max, '')
        const dateB = b[1].reduce((max, art) => art.createdAt > max ? art.createdAt : max, '')
        return dateB.localeCompare(dateA)
      })
      .map(([groupId, groupArticles]) => ({ groupId, articles: groupArticles }))
  })()

  const { data: detail, isLoading: detailLoading } = useQuery({
    queryKey: ['admin', 'news', selectedNewsId],
    queryFn: selectedNewsId && view === 'edit' ? () => adminNewsApi.getById(selectedNewsId) : skipToken,
    // Detail-by-id feeding the edit form: opening a different article must not
    // flash the previous one's content. Opt out of the global keepPreviousData.
    placeholderData: undefined,
  })

  const createMutation = useMutation({
    mutationFn: (data: CreateNewsRequest) => adminNewsApi.create(data),
    onSuccess: (news) => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'news'] })
      setSelectedNewsId(news.id)
      setView('edit')
    },
  })

  const deleteGroupMutation = useMutation({
    mutationFn: async (articleIds: string[]) => {
      for (const id of articleIds) {
        await adminNewsApi.delete(id)
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'news'] })
      setDeleteGroupArticles(null)
    },
  })

  const publishMutation = useMutation({
    mutationFn: (id: string) => adminNewsApi.publish(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'news'] }),
  })

  const unpublishMutation = useMutation({
    mutationFn: (id: string) => adminNewsApi.unpublish(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'news'] }),
  })

  const duplicateFromListMutation = useMutation({
    mutationFn: ({ sourceId, targetLanguage }: { sourceId: string; targetLanguage: string }) =>
      adminNewsApi.duplicateAsTranslation(sourceId, targetLanguage),
    onSuccess: (newDetail) => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'news'] })
      setSelectedNewsId(newDetail.id)
      setView('edit')
    },
  })

  const [deleteGroupArticles, setDeleteGroupArticles] = useState<string[] | null>(null)
  const [newsletterConfirmId, setNewsletterConfirmId] = useState<string | null>(null)

  const sendNewsletterMutation = useMutation({
    mutationFn: (id: string) => adminNewsApi.sendNewsletter(id),
    onSuccess: (result) => {
      setNewsletterConfirmId(null)
      showToast(t('news.newsletterSentSuccess', { count: result.subscriberCount }))
    },
  })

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

  if (view === 'edit' && selectedNewsId) {
    if (detailLoading || !detail) {
      return (
        <div className="flex items-center justify-center py-12">
          <LoadingSpinner />
        </div>
      )
    }
    return (
      <ArticleEditView
        key={detail.id}
        newsId={selectedNewsId}
        detail={detail}
        onBack={() => {
          setView('list')
          setSelectedNewsId(null)
        }}
      />
    )
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h2 className="text-xl font-semibold text-surface-100">{t('news.title')}</h2>
        <Button
          onClick={() => createMutation.mutate({ title: t('news.newArticleDefaultTitle'), language: 'pl' })}
          disabled={createMutation.isPending}
        >
          <Plus className="h-4 w-4 mr-2" />
          {t('news.addArticle')}
        </Button>
      </div>

      {groups.length === 0 ? (
        <div className="text-center text-surface-400 py-12">
          {t('news.noArticles')}
        </div>
      ) : (
        <div className="space-y-3">
          {groups.map(({ groupId, articles: groupArticles }) => (
            <TranslationGroupRow
              key={groupId}
              groupArticles={groupArticles}
              onEdit={(articleId) => {
                setSelectedNewsId(articleId)
                setView('edit')
              }}
              onDelete={(articleIds) => setDeleteGroupArticles(articleIds)}
              onPublish={(id) => publishMutation.mutate(id)}
              onUnpublish={(id) => unpublishMutation.mutate(id)}
              onSendNewsletter={(id) => setNewsletterConfirmId(id)}
              onCreateTranslation={(sourceId, targetLang) =>
                duplicateFromListMutation.mutate({ sourceId, targetLanguage: targetLang })
              }
              isCreatingTranslation={duplicateFromListMutation.isPending}
            />
          ))}
        </div>
      )}

      <ConfirmModal
        isOpen={!!deleteGroupArticles}
        title={t('news.deleteConfirmTitle')}
        message={t('news.deleteGroupConfirmMessage')}
        confirmText={t('news.delete')}
        onConfirm={() => deleteGroupArticles && deleteGroupMutation.mutate(deleteGroupArticles)}
        onClose={() => setDeleteGroupArticles(null)}
      />

      <ConfirmModal
        isOpen={!!newsletterConfirmId}
        title={t('news.newsletterConfirmTitle')}
        message={t('news.newsletterConfirmMessage')}
        confirmText={t('news.newsletterSend')}
        onConfirm={() => newsletterConfirmId && sendNewsletterMutation.mutate(newsletterConfirmId)}
        onClose={() => setNewsletterConfirmId(null)}
      />

    </div>
  )
}
