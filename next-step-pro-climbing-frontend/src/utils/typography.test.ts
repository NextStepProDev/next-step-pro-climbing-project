import { assert, test } from 'vitest'

import { fixOrphans } from './typography'

const N = '\u00A0'

test('one-letter words get a no-break space after them', () => {
  assert.strictEqual(fixOrphans('Obozy i wyjazdy'), `Obozy i${N}wyjazdy`)
  assert.strictEqual(fixOrphans('Szkoła w Krakowie'), `Szkoła w${N}Krakowie`)
  for (const letter of ['a', 'i', 'o', 'u', 'w', 'z', 'A', 'I', 'O', 'U', 'W', 'Z']) {
    assert.strictEqual(fixOrphans(`x ${letter} y`), `x ${letter}${N}y`)
  }
})

test('a run of one-letter words is glued all the way to the next word', () => {
  assert.strictEqual(fixOrphans('sprzęt i w górach'), `sprzęt i${N}w${N}górach`)
})

test('the start of the string, brackets and quotes count as a word start', () => {
  assert.strictEqual(fixOrphans('W górach'), `W${N}górach`)
  assert.strictEqual(fixOrphans('(z instruktorem)'), `(z${N}instruktorem)`)
  assert.strictEqual(fixOrphans('„a nie, jest”'), `„a${N}nie, jest”`)
})

test('a trailing space before the next element is fixed too', () => {
  assert.strictEqual(fixOrphans('Obozy i '), `Obozy i${N}`)
})

test('several whitespace characters collapse into one no-break space', () => {
  assert.strictEqual(fixOrphans('i\n   w domu'), `i${N}w${N}domu`)
})

test('letters inside or at the end of a word are left alone', () => {
  for (const text of [
    'pizza',
    'PZA',
    'ul. 1 Maja',
    'e-mail',
    'Libiąż',
    'cena x zł',
    'ąi',
    'koniec i',
  ]) {
    assert.strictEqual(fixOrphans(text), text)
  }
})

test('an existing no-break space before the letter still counts as a word start', () => {
  assert.strictEqual(fixOrphans(`i${N}w domu`), `i${N}w${N}domu`)
})

test('the glue is U+00A0 itself, not whatever character the source happens to hold', () => {
  assert.strictEqual(fixOrphans('i w').codePointAt(1), 0xa0)
})

test('applying it twice changes nothing', () => {
  const once = fixOrphans('sprzęt i w górach, a nie z domu')
  assert.strictEqual(fixOrphans(once), once)
})
