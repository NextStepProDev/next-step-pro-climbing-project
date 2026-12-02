import clsx from 'clsx'
import { useTranslation } from 'react-i18next'
import { sendShortcutKeys } from '../../utils/sendShortcut'

/**
 * "⌘+Enter — send" under a field that sends. Shown only where a precise pointer suggests a physical
 * keyboard: on a phone the shortcut does not exist and the line would be noise. Plain text, so CSS
 * hiding is enough here — there is nothing to tap or tab to (unlike the controls usePointerFine
 * guards).
 */
export function SendShortcutHint({ className, compact = false }: {
  className?: string
  /** The thread's smaller type, matching the file hint it sits under. */
  compact?: boolean
}) {
  const { t } = useTranslation('common')
  return (
    <p className={clsx('hidden pointer-fine:block text-surface-500', compact ? 'text-[11px]' : 'text-xs', className)}>
      {t('sendShortcut.hint', { keys: sendShortcutKeys() })}
    </p>
  )
}
