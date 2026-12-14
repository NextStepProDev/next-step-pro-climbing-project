import { describe, it, expect } from 'vitest'
import {
  CHALK_GAP_MIN_MS,
  CHALK_GAP_SPREAD_MS,
  CHALK_SOURCES,
  chalkAlpha,
  maxChalkFall,
  nextChalkGap,
  pickChalkSource,
  spawnPinch,
  stepChalk,
} from './heroChalk'

/** Deterministic stand-in for Math.random. */
function seq(...values: number[]): () => number {
  let i = 0
  return () => values[i++ % values.length]
}

describe('heroChalk', () => {
  it('should weigh the sources to a whole', () => {
    const total = CHALK_SOURCES.reduce((sum, s) => sum + s.weight, 0)

    expect(total).toBeCloseTo(1, 10)
  })

  it('should pick every source somewhere across the random range', () => {
    const picked = new Set<unknown>()
    for (let r = 0; r < 1; r += 0.01) picked.add(pickChalkSource(r))

    expect(picked.size).toBe(CHALK_SOURCES.length)
  })

  it('should still pick a source at the top of the random range', () => {
    expect(CHALK_SOURCES).toContain(pickChalkSource(0.9999999999))
  })

  it('should keep every source in the climber at the bottom right, never the feet on the left', () => {
    // The feet hook the roof left of x = 0.62; the hands and the bag sit right of it or below the harness.
    for (const s of CHALK_SOURCES) {
      expect(s.x).toBeGreaterThan(0.62)
      expect(s.y).toBeGreaterThan(0.5)
    }
  })

  it('should keep the pause between pinches between three and six seconds', () => {
    expect(nextChalkGap(0)).toBe(3000)
    expect(nextChalkGap(0.999)).toBeLessThan(6000)
    expect(CHALK_GAP_MIN_MS).toBeGreaterThanOrEqual(3000)
    expect(CHALK_GAP_MIN_MS + CHALK_GAP_SPREAD_MS).toBeLessThanOrEqual(6000)
  })

  it('should make a pinch of two to four specks that start falling down', () => {
    const low = spawnPinch(100, 100, seq(0))
    const high = spawnPinch(100, 100, seq(0.999))

    expect(low).toHaveLength(2)
    expect(high).toHaveLength(4)
    for (const s of [...low, ...high]) expect(s.vy).toBeGreaterThan(0)
  })

  it('should move specks by elapsed time, not by frame count', () => {
    const at60 = spawnPinch(0, 0, seq(0.5))
    const at120 = spawnPinch(0, 0, seq(0.5))

    let a = at60
    for (let i = 0; i < 60; i++) a = stepChalk(a, 1000 / 60, seq(0.5))
    let b = at120
    for (let i = 0; i < 120; i++) b = stepChalk(b, 1000 / 120, seq(0.5))

    expect(b[0].y).toBeCloseTo(a[0].y, 0)
  })

  it('should fade every speck out before it falls further than the canvas allows', () => {
    // The fastest speck the spawner can make, stepped until it dies.
    let specks = spawnPinch(0, 0, seq(0.999))
    let deepest = 0
    let lastAlpha = 1
    while (specks.length) {
      for (const s of specks) {
        deepest = Math.max(deepest, s.y)
        lastAlpha = chalkAlpha(s)
      }
      specks = stepChalk(specks, 1000 / 60, seq(0.5))
    }

    expect(deepest).toBeLessThanOrEqual(maxChalkFall() + 3)
    expect(lastAlpha).toBeLessThan(0.02)
  })

  it('should fade a speck in rather than pop it', () => {
    const [s] = spawnPinch(0, 0, seq(0.5))

    expect(chalkAlpha(s)).toBe(0)
  })
})
