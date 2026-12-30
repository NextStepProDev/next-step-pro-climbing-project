import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, act, cleanup } from '@testing-library/react'

// Same stub the other component tests use — keeps the assertions about the toast, not about
// translation, and avoids booting a second i18next instance in jsdom.
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'pl' } }),
  initReactI18next: { type: '3rdParty', init: () => {} },
}))

import { ToastProvider, useToast } from './ToastContext'

/**
 * Half the app's mutations define only `onSuccess`, so a rejected request used to produce no
 * visible reaction at all — the admin pressed Delete, the server said 409, and the screen simply
 * did not change. The MutationCache in main.tsx now dispatches `app:mutation-error` for exactly
 * those cases; this pins the listener that turns it into something the user can see.
 */
describe('ToastProvider mutation-error fallback', () => {
  beforeEach(() => {
    render(
      <ToastProvider>
        <div>content</div>
      </ToastProvider>,
    )
  })

  function emit(detail?: string) {
    act(() => {
      window.dispatchEvent(new CustomEvent('app:mutation-error', { detail }))
    })
  }

  it('shows the server message when a mutation fails unhandled', () => {
    emit('Slot has confirmed reservations')
    expect(screen.getByText('Slot has confirmed reservations')).toBeInTheDocument()
  })

  it('falls back to a generic message when the error carried none', () => {
    emit('')
    // Whatever the translation resolves to, the user must not be left with an empty toast.
    const alert = screen.getByRole('button', { name: 'close' }).parentElement
    expect(alert?.textContent?.trim().length ?? 0).toBeGreaterThan(0)
  })

  it('is announced by a screen reader', () => {
    // A live region must exist BEFORE its text arrives, or nothing is read out.
    const region = document.querySelector('[aria-live="polite"]')
    emit('Slot has confirmed reservations')
    expect(region).toHaveTextContent('Slot has confirmed reservations')
  })

  it('names the dismiss button', () => {
    // An icon-only button: without a label a screen reader announces just "button".
    emit('Zapisano')
    expect(screen.getByRole('button', { name: 'close' })).toBeInTheDocument()
  })

  it('stops listening once unmounted', () => {
    // A listener surviving unmount would stack a duplicate toast per remount. The old version of
    // this test never unmounted anything; it only proved a toast appears.
    const remove = vi.spyOn(window, 'removeEventListener')

    cleanup()

    expect(remove).toHaveBeenCalledWith('app:mutation-error', expect.any(Function))
    remove.mockRestore()
  })
})

/* The value was a fresh object on every render of the provider, and the provider re-renders on
   every toast shown and dismissed — so every useToast caller re-rendered with it. */
describe('ToastProvider value', () => {
  it('does not re-render a caller when a toast appears', () => {
    let renders = 0
    function Caller() {
      renders += 1
      const { showToast } = useToast()
      return <button onClick={() => showToast('Zapisano')}>show</button>
    }
    render(
      <ToastProvider>
        <Caller />
      </ToastProvider>,
    )
    const before = renders

    act(() => screen.getByText('show').click())

    expect(screen.getByText('Zapisano')).toBeInTheDocument()
    expect(renders).toBe(before)
  })
})
