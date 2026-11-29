import { describe, it, expect, afterEach, vi } from 'vitest'
import { adminApi } from './client'
import { saveTokens } from '../utils/tokenStorage'

/**
 * The unload revert is the one request allowed to skip fetchApi, so its shape is pinned here:
 * it must leave synchronously (fetch already called when the function returns — nothing awaited
 * during `beforeunload` is guaranteed to run), survive the page (`keepalive`), and never mail
 * anyone about a move that was never confirmed.
 */
describe('adminApi.revertSlotMoveOnUnload', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it('sends the original term synchronously, with keepalive and without notifications', () => {
    saveTokens({ accessToken: 'access-token', refreshToken: 'refresh-token', expiresIn: 900 })
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    adminApi.revertSlotMoveOnUnload('slot-1', { date: '2030-06-10', startTime: '10:00', endTime: '11:30' })

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('/api/admin/slots/slot-1')
    expect(init.method).toBe('PUT')
    expect(init.keepalive).toBe(true)
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer access-token')
    expect(JSON.parse(init.body as string)).toEqual({
      date: '2030-06-10',
      startTime: '10:00',
      endTime: '11:30',
      sendNotifications: false,
    })
  })

  it('handles a failed send instead of leaving an unhandled rejection behind', async () => {
    const failed = Promise.reject(new TypeError('Failed to fetch'))
    const handled = vi.spyOn(failed, 'catch')
    vi.stubGlobal('fetch', vi.fn().mockReturnValue(failed))

    adminApi.revertSlotMoveOnUnload('slot-1', { date: '2030-06-10', startTime: '10:00', endTime: '11:30' })

    expect(handled).toHaveBeenCalledTimes(1)
    await expect(handled.mock.results[0].value).resolves.toBeUndefined()
  })
})
