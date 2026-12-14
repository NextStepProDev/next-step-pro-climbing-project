// Chalk dust falling from the little climber in the hero logo — the pure half (no DOM, no clock),
// so the sources, the rhythm and the physics can be tested without a canvas.

export interface ChalkSource {
  /** Position as a fraction of the logo box (both logo files share the drawing). */
  x: number
  y: number
  /** Share of the pinches that come from here; the weights add up to 1. */
  weight: number
}

/**
 * The climber hangs under a roof at the bottom right of the logo. Chalk comes from the two hands
 * gripping the roof edge and from the bag hanging at the harness — never from the feet (decided
 * with the owner: dust trailing off a heel hook reads as dirt, not as chalk). The hands carry most
 * of it; the bag puffs now and then.
 */
export const CHALK_SOURCES: readonly ChalkSource[] = [
  { x: 0.795, y: 0.575, weight: 0.4 }, // right hand, at the roof edge
  { x: 0.735, y: 0.585, weight: 0.35 }, // left hand
  { x: 0.645, y: 0.855, weight: 0.25 }, // chalk bag
]

/** Picks a source for one pinch; `r` is a uniform random number in [0, 1). */
export function pickChalkSource(r: number): ChalkSource {
  let left = r
  for (const source of CHALK_SOURCES) {
    left -= source.weight
    if (left < 0) return source
  }
  // Only reachable through floating-point rounding at r ≈ 1.
  return CHALK_SOURCES[CHALK_SOURCES.length - 1]
}

/**
 * Quiet time before the next pinch: 3–6 s, randomised so it never ticks like a metronome. The
 * owner asked for "much rarer" than the first preview (a puff every 0.9 s read as smoke) — this is
 * an accent you notice now and then, not a stream.
 */
export const CHALK_GAP_MIN_MS = 3000
export const CHALK_GAP_SPREAD_MS = 3000
export function nextChalkGap(r: number): number {
  return CHALK_GAP_MIN_MS + r * CHALK_GAP_SPREAD_MS
}

/** The first pinch comes soon after the logo has landed, so the effect is discoverable. */
export const CHALK_FIRST_GAP_MS = 1500

export interface ChalkSpeck {
  x: number
  y: number
  vx: number
  vy: number
  radius: number
  age: number
  life: number
}

/** One pinch: 2–4 specks at the source point (in logo-box pixels), drifting down. */
export function spawnPinch(sourceX: number, sourceY: number, random: () => number): ChalkSpeck[] {
  const count = 2 + Math.floor(random() * 3)
  const specks: ChalkSpeck[] = []
  for (let i = 0; i < count; i++) {
    specks.push({
      x: sourceX + (random() - 0.5) * 6,
      y: sourceY + random() * 3,
      vx: (random() - 0.5) * 0.16,
      vy: 0.1 + random() * 0.2,
      radius: 0.9 + random() * 1.3,
      age: 0,
      life: 2800 + random() * 2000,
    })
  }
  return specks
}

// The speeds above are pixels per 60 Hz frame; `step` scales by real elapsed time so a 120 Hz
// screen does not drop the chalk twice as fast.
const FRAME_MS = 1000 / 60
const GRAVITY = 0.0015
const DRIFT = 0.01

/**
 * How far a speck can fall before it has faded out — the canvas must reach at least this far below
 * the logo, or specks get cut by its edge instead of fading (seen in the preview: 5 of 150 frames).
 */
export function maxChalkFall(): number {
  const frames = (2800 + 2000) / FRAME_MS
  return 0.3 * frames + 0.5 * GRAVITY * frames * frames
}

/** Advances every speck by `dtMs` and drops the ones that have faded out. */
export function stepChalk(specks: ChalkSpeck[], dtMs: number, random: () => number): ChalkSpeck[] {
  const k = dtMs / FRAME_MS
  const alive: ChalkSpeck[] = []
  for (const s of specks) {
    s.age += dtMs
    if (s.age >= s.life) continue
    s.x += s.vx * k
    s.y += s.vy * k
    s.vx += (random() - 0.5) * DRIFT * k
    s.vy += GRAVITY * k
    alive.push(s)
  }
  return alive
}

/** Fades in over the first 15% of its life, then out — a speck never pops in or vanishes. */
export function chalkAlpha(s: ChalkSpeck): number {
  const t = s.age / s.life
  const ramp = t < 0.15 ? t / 0.15 : 1 - (t - 0.15) / 0.85
  return Math.max(0, ramp) * 0.9
}
