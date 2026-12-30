import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { HeroLogo } from './HeroLogo'
import { CHALK_FIRST_GAP_MS } from '../../utils/heroChalk'

interface Env {
  wide: boolean
  motionOk: boolean
  mouse: boolean
}

/** jsdom has no matchMedia: answer the three questions HeroLogo asks. */
function stubEnv({ wide, motionOk, mouse }: Env) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    get matches() {
      if (query.includes('min-width')) return wide
      if (query.includes('prefers-reduced-motion')) return motionOk
      if (query.includes('pointer: fine')) return mouse
      throw new Error(`unexpected query ${query}`)
    },
    addEventListener: () => {},
    removeEventListener: () => {},
  }))
}

let raf: ReturnType<typeof vi.fn>

beforeEach(() => {
  raf = vi.fn(() => 1)
  vi.stubGlobal('requestAnimationFrame', raf)
  vi.stubGlobal('cancelAnimationFrame', vi.fn())
  // jsdom implements no 2D context; a no-op one lets the loop start.
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
    () =>
      ({
        setTransform() {},
        clearRect() {},
        beginPath() {},
        arc() {},
        fill() {},
      }) as unknown as CanvasRenderingContext2D,
  )
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const chalk = (c: HTMLElement) => c.querySelector('canvas.hero-logo-chalk')
const torch = (c: HTMLElement) => c.querySelector('.hero-logo-torch')

/**
 * The entrance animation ends. jsdom has no `AnimationEvent`, so React's vendor detection falls
 * back to listening for `webkitAnimationEnd` and `fireEvent.animationEnd` (plain `animationend`)
 * never reaches the handler — measured, not assumed. Browsers take the standard name.
 */
function land() {
  fireEvent(screen.getByAltText('logo'), new Event('webkitAnimationEnd', { bubbles: true }))
}

describe('HeroLogo', () => {
  it('should hold every effect until the entrance has finished', () => {
    stubEnv({ wide: true, motionOk: true, mouse: true })
    const { container } = render(<HeroLogo src="/logo.png" alt="logo" revealed />)

    expect(chalk(container)).toBeNull()
    expect(raf).not.toHaveBeenCalled()

    land()

    expect(chalk(container)).not.toBeNull()
    expect(torch(container)).not.toBeNull()
    expect(raf).toHaveBeenCalled()
  })

  it('should run nothing when the visitor asked for reduced motion', () => {
    stubEnv({ wide: true, motionOk: false, mouse: true })
    const { container } = render(<HeroLogo src="/logo.png" alt="logo" revealed />)
    land()

    expect(chalk(container)).toBeNull()
    expect(torch(container)).toBeNull()
    expect(raf).not.toHaveBeenCalled()
  })

  it('should leave phones with the plain logo', () => {
    stubEnv({ wide: false, motionOk: true, mouse: false })
    const { container } = render(<HeroLogo src="/logo.png" alt="logo" revealed />)
    land()

    expect(chalk(container)).toBeNull()
    expect(raf).not.toHaveBeenCalled()
  })

  it('should drop the cursor light on a touch screen but keep the chalk', () => {
    stubEnv({ wide: true, motionOk: true, mouse: false })
    const { container } = render(<HeroLogo src="/logo.png" alt="logo" revealed />)
    land()

    expect(chalk(container)).not.toBeNull()
    expect(torch(container)).toBeNull()
  })

  it('should stop drawing between pinches and wake for the next one', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      stubEnv({ wide: true, motionOk: true, mouse: false })
      render(<HeroLogo src="/logo.png" alt="logo" revealed />)
      land()
      const runFrame = (now: number) => (raf.mock.lastCall![0] as FrameRequestCallback)(now)

      runFrame(16)
      expect(raf, 'an empty canvas asks for no more frames').toHaveBeenCalledTimes(1)

      vi.advanceTimersByTime(CHALK_FIRST_GAP_MS)
      expect(raf, 'the pinch is due').toHaveBeenCalledTimes(2)
      runFrame(2000)
      expect(raf, 'chalk is falling').toHaveBeenCalledTimes(3)
    } finally {
      vi.useRealTimers()
    }
  })

  it('should mask the cursor light with the current logo file', () => {
    stubEnv({ wide: true, motionOk: true, mouse: true })
    const { container, rerender } = render(<HeroLogo src="/logo-white.png" alt="logo" revealed />)
    land()
    rerender(<HeroLogo src="/logo-black.png" alt="logo" revealed />)

    const spot = torch(container)?.firstElementChild as HTMLElement
    expect(spot.style.maskImage).toContain('/logo-black.png')
  })

  it('should wait for the replayed entrance after the heading retypes', () => {
    stubEnv({ wide: true, motionOk: true, mouse: true })
    const { container, rerender } = render(<HeroLogo src="/logo.png" alt="logo" revealed />)
    land()
    expect(chalk(container)).not.toBeNull()

    rerender(<HeroLogo src="/logo.png" alt="logo" revealed={false} />)
    rerender(<HeroLogo src="/logo.png" alt="logo" revealed />)

    expect(chalk(container)).toBeNull()
  })
})
