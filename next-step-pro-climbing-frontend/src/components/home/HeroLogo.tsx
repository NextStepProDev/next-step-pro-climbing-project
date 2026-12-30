import { useEffect, useRef, useState, type AnimationEvent } from 'react'
import { useMediaQuery } from '../../hooks/useMediaQuery'
import { usePointerFine } from '../../hooks/usePointerFine'
import {
  CHALK_FIRST_GAP_MS,
  chalkAlpha,
  maxChalkFall,
  nextChalkGap,
  pickChalkSource,
  spawnPinch,
  stepChalk,
  type ChalkSpeck,
} from '../../utils/heroChalk'

// Tailwind's `sm` — the same line where the CSS swaps the entrance and the glow for the plaque.
const WIDE_QUERY = '(min-width: 40rem)'
const MOTION_OK_QUERY = '(prefers-reduced-motion: no-preference)'

// The chalk canvas overhangs the logo box: sideways and up for drift, and below by the full
// fall, so a speck always fades out before it reaches the canvas edge (a cut speck reads as a
// glitch — the preview clipped 5 of 150 frames with a 60 px pad).
const PAD = 60
const PAD_BOTTOM = Math.ceil(maxChalkFall()) + 12
// Cursor light: full strength over the logo, fading to nothing this far away.
const TORCH_REACH_PX = 220
// Plaque shadow at rest (cursor in the middle): the light falls from top left.
const SHADOW_REST_X = 2
const SHADOW_REST_Y = 4
// Closer than this to its target, the shadow has stopped moving as far as an eye can tell.
const SHADOW_SETTLED_PX = 0.01

interface HeroLogoProps {
  src: string
  alt: string
  /** The heading has been typed out: the logo makes its entrance now. */
  revealed: boolean
}

/**
 * The hero logo and its quiet life after the entrance, decided with the owner from two rounds of
 * live previews:
 * - from `sm` up the logo "climbs" in (revealed bottom-up, rising a few pixels) and sits on the
 *   rock like a plaque — a real shadow instead of the blue glow, which a light logo on light rock
 *   could not show at all (CSS, `index.css`);
 * - now and then a pinch of chalk falls from the little climber's hands or chalk bag;
 * - with a mouse, a soft light follows the cursor over the logo and the plaque shadow falls away
 *   from it.
 * Phones keep the old entrance and glow. Reduced motion keeps only the still shadow: the CSS
 * entrance collapses globally, and the JS below never starts.
 */
export function HeroLogo({ src, alt, revealed }: HeroLogoProps) {
  const wide = useMediaQuery(WIDE_QUERY)
  const motionOk = useMediaQuery(MOTION_OK_QUERY)
  const mouse = usePointerFine()

  // The entrance has finished. Reset when the heading retypes (language change), because the
  // entrance replays and the effects must not run over a logo that is still coming in.
  const [landed, setLanded] = useState(false)
  const [prevRevealed, setPrevRevealed] = useState(revealed)
  if (prevRevealed !== revealed) {
    setPrevRevealed(revealed)
    if (!revealed) setLanded(false)
  }

  const live = revealed && landed && wide && motionOk
  const withCursor = live && mouse

  const wrapRef = useRef<HTMLDivElement>(null)
  const imgRef = useRef<HTMLImageElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const torchRef = useRef<HTMLDivElement>(null)
  const spotRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!live) return
    const wrap = wrapRef.current
    const img = imgRef.current
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d') ?? null
    if (!wrap || !img || !canvas || !ctx) return

    let specks: ChalkSpeck[] = []
    let frameId = 0
    let wakeId = 0
    let onScreen = false
    let last = 0
    let sleptAt = 0
    let sinceSpawn = 0
    let gap = CHALK_FIRST_GAP_MS
    let canvasKey = ''
    let pointerX = -1e4
    let pointerY = -1e4
    let shadowX = SHADOW_REST_X
    let shadowY = SHADOW_REST_Y

    const onPointerMove = (e: PointerEvent) => {
      pointerX = e.clientX
      pointerY = e.clientY
      wake()
    }

    const frame = (now: number) => {
      // Clamp: after a background tab or a long frame the chalk must not jump a second ahead.
      const dt = last ? Math.min(now - last, 50) : 16
      last = now
      const w = img.offsetWidth
      const h = img.offsetHeight
      const dpr = window.devicePixelRatio || 1

      const key = `${w}x${h}@${dpr}`
      if (key !== canvasKey) {
        canvasKey = key
        const cw = w + PAD * 2
        const ch = h + PAD + PAD_BOTTOM
        canvas.style.left = `${-PAD}px`
        canvas.style.top = `${-PAD}px`
        canvas.style.width = `${cw}px`
        canvas.style.height = `${ch}px`
        canvas.width = Math.round(cw * dpr)
        canvas.height = Math.round(ch * dpr)
      }

      sinceSpawn += dt
      if (sinceSpawn >= gap) {
        sinceSpawn = 0
        gap = nextChalkGap(Math.random())
        const source = pickChalkSource(Math.random())
        specks = specks.concat(spawnPinch(PAD + source.x * w, PAD + source.y * h, Math.random))
      }
      specks = stepChalk(specks, dt, Math.random)

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      // White dust on the white logo of the dark theme; graphite on the black one of the light theme.
      const rgb = document.documentElement.dataset.theme === 'light' ? '70,70,70' : '255,255,255'
      for (const s of specks) {
        ctx.fillStyle = `rgba(${rgb},${chalkAlpha(s).toFixed(3)})`
        ctx.beginPath()
        ctx.arc(s.x, s.y, s.radius, 0, Math.PI * 2)
        ctx.fill()
      }

      let settled = true
      if (mouse) {
        const k = dt / (1000 / 60)
        const cx = window.innerWidth / 2
        const cy = window.innerHeight / 2
        const targetX = pointerX < -1e3 ? SHADOW_REST_X : SHADOW_REST_X - ((pointerX - cx) / cx) * 2.5
        const targetY = pointerY < -1e3 ? SHADOW_REST_Y : SHADOW_REST_Y - ((pointerY - cy) / cy) * 2
        shadowX += (targetX - shadowX) * Math.min(1, 0.08 * k)
        shadowY += (targetY - shadowY) * Math.min(1, 0.08 * k)
        settled = Math.hypot(targetX - shadowX, targetY - shadowY) < SHADOW_SETTLED_PX
        img.style.setProperty('--plaque-x', `${shadowX.toFixed(2)}px`)
        img.style.setProperty('--plaque-y', `${shadowY.toFixed(2)}px`)

        const torch = torchRef.current
        const spot = spotRef.current
        if (torch && spot) {
          const r = img.getBoundingClientRect()
          const dx = Math.max(r.left - pointerX, 0, pointerX - r.right)
          const dy = Math.max(r.top - pointerY, 0, pointerY - r.bottom)
          const near = Math.max(0, 1 - Math.hypot(dx, dy) / TORCH_REACH_PX)
          torch.style.opacity = near.toFixed(3)
          if (near > 0) {
            spot.style.background = `radial-gradient(circle 75px at ${pointerX - r.left}px ${pointerY - r.top}px, rgba(255,255,255,0.95), rgba(225,238,255,0.35) 45%, transparent 75%)`
          }
        }
      }

      if (specks.length === 0 && settled) {
        // Nothing moves until the next pinch: sleep instead of redrawing an empty canvas.
        frameId = 0
        wakeId = window.setTimeout(() => {
          sinceSpawn = gap
          wake()
        }, gap - sinceSpawn)
        sleptAt = now
        return
      }
      frameId = requestAnimationFrame(frame)
    }

    const wake = () => {
      if (frameId || !onScreen) return
      window.clearTimeout(wakeId)
      if (sleptAt) {
        // Woken early by the cursor: the time asleep still counts towards the next pinch.
        sinceSpawn = Math.max(sinceSpawn, Math.min(gap, sinceSpawn + performance.now() - sleptAt))
        sleptAt = 0
      }
      last = 0
      frameId = requestAnimationFrame(frame)
    }
    const stop = () => {
      onScreen = false
      sleptAt = 0
      window.clearTimeout(wakeId)
      cancelAnimationFrame(frameId)
      frameId = 0
    }

    // Scrolled away from the hero: no loop at all, not a loop drawing off screen.
    const observer = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting) {
        onScreen = true
        wake()
      } else stop()
    })
    observer.observe(wrap)
    if (mouse) {
      window.addEventListener('pointermove', onPointerMove, { passive: true })
      // The logo moves under a still cursor, and the light has to follow.
      window.addEventListener('scroll', wake, { passive: true })
    }

    return () => {
      stop()
      observer.disconnect()
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('scroll', wake)
      img.style.removeProperty('--plaque-x')
      img.style.removeProperty('--plaque-y')
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.clearRect(0, 0, canvas.width, canvas.height)
    }
  }, [live, mouse])

  const onAnimationEnd = (e: AnimationEvent<HTMLImageElement>) => {
    if (e.target === e.currentTarget) setLanded(true)
  }

  const mask = `url("${src}")`
  return (
    <div ref={wrapRef} className="relative w-fit mx-auto mb-4 sm:mb-6">
      {/* The logo follows the theme, like every other logo in the app (navbar, footer, login):
          in the light theme the hero photo is veiled to the cream page background, so the white
          logo washes out into it. It makes its entrance (hero-logo-in) as the FINALE — only after
          the heading is typed out. */}
      <img
        ref={imgRef}
        src={src}
        alt={alt}
        style={{ animationDelay: '1100ms' }}
        onAnimationEnd={onAnimationEnd}
        className={`h-20 sm:h-36 lg:h-40 drop-shadow-[0_0_30px_rgba(59,130,246,0.3)] ${revealed ? 'hero-logo-in' : 'opacity-0'}`}
      />
      {withCursor && (
        <div ref={torchRef} aria-hidden="true" className="hero-logo-torch">
          {/* Masked by the logo file itself, so the light lands only on the drawing; the mask
              follows `src`, which flips with the theme (the two files differ in their alpha). */}
          <div ref={spotRef} style={{ maskImage: mask, WebkitMaskImage: mask }} />
        </div>
      )}
      {live && <canvas ref={canvasRef} aria-hidden="true" className="hero-logo-chalk" />}
    </div>
  )
}
