import { describe, expect, it } from 'vitest'
import { mailtoHref } from './mailto'

describe('mailtoHref', () => {
  it('leaves an ordinary address readable', () => {
    expect(mailtoHref('ola.nowak+skaly@example.com')).toBe('mailto:ola.nowak%2Bskaly@example.com')
  })

  it('keeps an address from adding recipients or a subject', () => {
    expect(mailtoHref('a?bcc=zly@example.com')).toBe('mailto:a%3Fbcc%3Dzly@example.com')
    expect(mailtoHref('a&body=x@example.com')).toBe('mailto:a%26body%3Dx@example.com')
  })
})
