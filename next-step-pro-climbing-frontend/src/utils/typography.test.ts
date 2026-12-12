import { assert, test } from 'vitest'

import { fixOrphans, fixOrphansInHtml } from './typography'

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

test('in HTML only the text between tags is fixed', () => {
  assert.strictEqual(
    fixOrphansInHtml('<p>Skała i ludzie, <a href="/a b">z nami</a> w górach</p>'),
    `<p>Skała i${N}ludzie, <a href="/a b">z${N}nami</a> w${N}górach</p>`,
  )
})

test('in HTML code, preformatted text and scripts are left as written', () => {
  const html = '<pre>a b</pre><code>i w</code><script>var a = i ? 1 : 2</script><style>a b {}</style>'
  assert.strictEqual(fixOrphansInHtml(html), html)
  assert.strictEqual(fixOrphansInHtml('<pre>a b</pre> i w domu'), `<pre>a b</pre> i${N}w${N}domu`)
})

test('an HTML comment is not text', () => {
  assert.strictEqual(fixOrphansInHtml('<!-- a b --><p>a b</p>'), `<!-- a b --><p>a${N}b</p>`)
})

test('in HTML a &nbsp; entity before a one-letter word counts as a space', () => {
  assert.strictEqual(fixOrphansInHtml('<p>skała&nbsp;i ludzie</p>'), `<p>skała${N}i${N}ludzie</p>`)
})

test('in HTML only real no-break space entities are read as one', () => {
  // Entity names are case-sensitive: the browser shows "&NBSP;" as typed.
  assert.strictEqual(fixOrphansInHtml('<p>x&NBSP;i y</p>'), `<p>x&NBSP;i y</p>`)
  assert.strictEqual(fixOrphansInHtml('<p>x&#xA0;i y</p>'), `<p>x${N}i${N}y</p>`)
})
