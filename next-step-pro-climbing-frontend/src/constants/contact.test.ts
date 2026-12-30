import { expect, it } from 'vitest'
import { CONTACT } from './contact'

/**
 * Another channel carries the same display name, "Zero Gravity Lab", under @ZeroGravityLab. A guess
 * from the name sent visitors there, so the handle confirmed by the owner is pinned here.
 */
it('links to the school\'s own YouTube channel', () => {
  expect(CONTACT.youtube).toBe('https://www.youtube.com/@zerogravityclimbingschool')
})
