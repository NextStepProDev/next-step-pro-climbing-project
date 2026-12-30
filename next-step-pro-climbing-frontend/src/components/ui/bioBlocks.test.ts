import { describe, it, expect } from 'vitest'
import { deserializeBio, serializeBio } from './bioBlocks'

describe('deserializeBio', () => {
  it('should read back what was saved', () => {
    const blocks = [
      { type: 'text' as const, content: 'Cześć' },
      { type: 'image' as const, url: '/api/files/a.jpg', alt: '' },
    ]
    expect(deserializeBio(serializeBio(blocks))).toEqual(blocks)
    expect(deserializeBio('[]')).toEqual([])
  })

  it.each(['[2019, 2021]', '["mistrz Polski"]', '[null]', '[oboz] w Tatrach'])(
    'should treat %s as the text it is, not as saved blocks', (bio) => {
      expect(deserializeBio(bio)).toEqual([{ type: 'text', content: bio }])
    })
})
