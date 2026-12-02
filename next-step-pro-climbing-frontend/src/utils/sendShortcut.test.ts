import { describe, it, expect, vi, afterEach } from 'vitest'
import { isSendShortcut, sendShortcutKeys } from './sendShortcut'

const key = (over: Partial<{ key: string; metaKey: boolean; ctrlKey: boolean }>) =>
  ({ key: 'Enter', metaKey: false, ctrlKey: false, ...over })

describe('isSendShortcut', () => {
  it('sends on Ctrl+Enter and ⌘+Enter, on any system', () => {
    expect(isSendShortcut(key({ ctrlKey: true }))).toBe(true)
    expect(isSendShortcut(key({ metaKey: true }))).toBe(true)
  })

  it('leaves Enter alone, and Ctrl with any other key', () => {
    expect(isSendShortcut(key({}))).toBe(false)
    expect(isSendShortcut(key({ key: 'b', ctrlKey: true }))).toBe(false)
  })
})

describe('sendShortcutKeys', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('names ⌘ on a Mac and Ctrl elsewhere', () => {
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 15_0)' })
    expect(sendShortcutKeys()).toBe('⌘+Enter')
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' })
    expect(sendShortcutKeys()).toBe('Ctrl+Enter')
  })
})
