import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import i18n, { i18nReady } from '../i18n'
import { newsApi } from './client'

/**
 * An id from the address bar goes into the path of a request. `/news/..%2Fadmin%2Fusers` reaches the
 * page as `../admin/users`, and the browser would resolve it to a different endpoint than the page asked for.
 */
describe('an id that climbs out of its endpoint', () => {
  beforeAll(() => i18nReady)
  afterEach(() => vi.restoreAllMocks())

  it.each(['../admin/users', '..', 'x/../../admin', '%2e%2e/admin', '..\\admin', '.'])('is not sent: %s', async id => {
    const fetch = vi.spyOn(globalThis, 'fetch')

    await expect(newsApi.getById(id)).rejects.toMatchObject({
      status: 404,
      message: i18n.t('notFound', { ns: 'errors' }),
    })
    expect(fetch).not.toHaveBeenCalled()
  })

  it('leaves dots in a search alone', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', {
      headers: { 'Content-Type': 'application/json' },
    }))

    await newsApi.getById('3f2a?q=a/../b')

    expect(fetch).toHaveBeenCalledOnce()
  })
})
