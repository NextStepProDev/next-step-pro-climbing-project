import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { X, CheckCircle, AlertCircle } from 'lucide-react'
import clsx from 'clsx'

type ToastType = 'success' | 'error'

interface Toast {
  id: number
  message: string
  type: ToastType
}

interface ToastContextValue {
  showToast: (message: string, type?: ToastType) => void
}

const ToastContext = createContext<ToastContextValue | null>(null)

// An error is often the only account of what went wrong, so it stays long enough to read.
const SUCCESS_MS = 3500
const ERROR_MS = 8000

let nextId = 0

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const { t } = useTranslation('errors')
  const [toasts, setToasts] = useState<Toast[]>([])

  const showToast = useCallback((message: string, type: ToastType = 'success') => {
    const id = nextId++
    setToasts(prev => [...prev, { id, message, type }])
    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id))
    }, type === 'error' ? ERROR_MS : SUCCESS_MS)
  }, [])

  const dismiss = useCallback((id: number) => {
    setToasts(prev => prev.filter(t => t.id !== id))
  }, [])

  // Safety net for mutations that never defined an onError — see the MutationCache in main.tsx.
  // fetchApi has already turned the response into a human-readable message by this point; the
  // generic string only covers a throw that carried none.
  useEffect(() => {
    const handler = (event: Event) => {
      const message = (event as CustomEvent<string>).detail
      showToast(message || t('unexpected', { ns: 'errors' }), 'error')
    }
    window.addEventListener('app:mutation-error', handler)
    return () => window.removeEventListener('app:mutation-error', handler)
  }, [showToast, t])

  // Memoised: the provider re-renders on every toast shown and dismissed, and a fresh object here
  // re-rendered every component that calls useToast — most of the admin panel — each time.
  const value = useMemo(() => ({ showToast }), [showToast])

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div aria-live="polite" className="fixed bottom-4 right-4 z-[200] flex flex-col gap-2 pointer-events-none">
        {toasts.map(toast => (
          <div
            key={toast.id}
            className={clsx(
              'pointer-events-auto flex items-center gap-3 px-4 py-3 rounded-lg shadow-lg border animate-[slide-in-right_0.3s_ease-out]',
              toast.type === 'success'
                ? 'bg-surface-800 border-green-600/40 text-green-300'
                : 'bg-surface-800 border-rose-600/40 text-rose-300'
            )}
          >
            {toast.type === 'success'
              ? <CheckCircle className="w-4 h-4 flex-shrink-0" />
              : <AlertCircle className="w-4 h-4 flex-shrink-0" />
            }
            <span className="text-sm">{toast.message}</span>
            <button
              type="button"
              aria-label={t('close', { ns: 'common' })}
              onClick={() => dismiss(toast.id)}
              className="ml-2 text-surface-400 hover:text-surface-200 transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export function useToast() {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error('useToast must be used within ToastProvider')
  return ctx
}
