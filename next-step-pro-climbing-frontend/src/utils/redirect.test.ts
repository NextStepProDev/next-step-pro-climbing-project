import { beforeEach, describe, expect, it } from 'vitest'
import { consumeRedirectPath, saveRedirectPath } from './redirect'

describe('consumeRedirectPath', () => {
  beforeEach(() => sessionStorage.clear())

  it('should give the saved page back once', () => {
    saveRedirectPath('/my-reservations?tab=calendar')

    expect(consumeRedirectPath()).toBe('/my-reservations?tab=calendar')
    expect(consumeRedirectPath()).toBeNull()
  })

  // A browser reads both as another site, so signing in would hand the person over to it.
  it.each(['//evil.example', '/\\evil.example', '/\t/evil.example', '/\n/evil.example', 'https://evil.example', 'javascript:alert(1)'])(
    'should refuse %j',
    (path) => {
      saveRedirectPath(path)

      expect(consumeRedirectPath()).toBeNull()
    },
  )
})
