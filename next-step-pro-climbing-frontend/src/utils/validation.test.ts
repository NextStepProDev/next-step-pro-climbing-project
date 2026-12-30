import { beforeAll, describe, expect, it } from 'vitest'
import { i18nReady } from '../i18n'
import { validatePassword } from './validation'

const verdict = (password: string) => validatePassword(password, password)

beforeAll(() => i18nReady)

describe('validatePassword', () => {
  it('should accept a password of 10 to 72 bytes', () => {
    expect(verdict('abcdefghij')).toBeNull()
    expect(verdict('a'.repeat(72))).toBeNull()
  })

  it('should refuse a short one', () => {
    expect(verdict('abcdefghi')).toMatch(/10/)
  })

  // The server stores 72 BYTES: 40 accented letters are 80 of them.
  it('should count bytes, not letters, at the upper limit', () => {
    expect(verdict('a'.repeat(73))).not.toBeNull()
    expect(verdict('ż'.repeat(40))).not.toBeNull()
    expect(verdict('ż'.repeat(36))).toBeNull()
  })
})
