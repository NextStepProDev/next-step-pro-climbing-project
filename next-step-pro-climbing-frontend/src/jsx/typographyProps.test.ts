import { assert, test } from 'vitest'

import { withTypography } from './typographyProps'

const N = '\u00A0'

test('a string child of an HTML element is fixed', () => {
  assert.deepEqual(withTypography('p', { children: 'Obozy i wyjazdy' }), {
    children: `Obozy i${N}wyjazdy`,
  })
})

test('strings in a children array are fixed, elements are left as they are', () => {
  const link = { type: 'a' }
  const props = withTypography('p', { className: 'x', children: ['Obozy i ', link] })
  assert.deepEqual(props, { className: 'x', children: [`Obozy i${N}`, link] })
})

test('children passed to a component are fixed too — library components render them out of reach', () => {
  assert.deepEqual(
    withTypography(function Link() {}, { href: '/obozy', children: 'Obozy i wyjazdy' }),
    {
      href: '/obozy',
      children: `Obozy i${N}wyjazdy`,
    },
  )
})

test('raw text elements are left alone', () => {
  for (const tag of ['style', 'script', 'code', 'pre', 'textarea']) {
    const props = { children: '.a i { color: red }' }
    assert.strictEqual(withTypography(tag, props), props)
  }
})

test('the same object comes back when there is nothing to fix', () => {
  const props = { children: ['Kursy', 2] }
  assert.strictEqual(withTypography('p', props), props)
  assert.strictEqual(withTypography('p', null), null)
})

test('HTML set through dangerouslySetInnerHTML is fixed between its tags', () => {
  assert.deepEqual(
    withTypography('div', { className: 'x', dangerouslySetInnerHTML: { __html: '<p>Skała i ludzie</p>' } }),
    { className: 'x', dangerouslySetInnerHTML: { __html: `<p>Skała i${N}ludzie</p>` } },
  )
})

test('a script with inner HTML (JSON-LD) is left alone', () => {
  const props = { type: 'application/ld+json', dangerouslySetInnerHTML: { __html: '{"a": "i w"}' } }
  assert.strictEqual(withTypography('script', props), props)
})
