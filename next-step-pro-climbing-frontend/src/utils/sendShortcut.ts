/**
 * One rule for every field that sends a message (the chat on both sides, the training thread and a
 * correction in it): Enter is a new line — lists carry on with it — and Ctrl+Enter or ⌘+Enter sends.
 * Enter used to send in the thread and break the line in the chat, so the same key did opposite
 * things a screen apart. Ctrl and ⌘ both count on every system: a Windows keyboard on a Mac and the
 * reverse are common, and neither combination means anything else in a text field.
 */
export function isSendShortcut(e: { key: string; metaKey: boolean; ctrlKey: boolean }): boolean {
  return e.key === 'Enter' && (e.metaKey || e.ctrlKey)
}

/** The keys as this person's keyboard prints them, for the hint under the field. */
export function sendShortcutKeys(): string {
  const platform = typeof navigator === 'undefined' ? '' : navigator.userAgent
  return /Mac|iPhone|iPad/.test(platform) ? '⌘+Enter' : 'Ctrl+Enter'
}
