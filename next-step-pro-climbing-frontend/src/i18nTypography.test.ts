import { assert, test } from 'vitest'

import i18n, { i18nReady, ON_DEMAND_NAMESPACES } from './i18n'

// Every Polish translation, `<Trans>` texts included, comes out of i18next with
// no one-letter word followed by an ordinary space (the post-processor in
// i18n.ts). Walks the resources, so a new key is covered without a new test.
function keys(value: unknown, prefix = ''): string[] {
  if (typeof value === 'string') return [prefix]
  if (value === null || typeof value !== 'object') return []
  return Object.entries(value).flatMap(([k, v]) => keys(v, prefix ? `${prefix}.${k}` : k))
}

test('no Polish translation leaves a one-letter word before an ordinary space', async () => {
  await i18nReady
  await i18n.changeLanguage('pl')
  await i18n.loadNamespaces([...ON_DEMAND_NAMESPACES])
  const orphans: string[] = []
  let checked = 0
  for (const ns of Object.keys(i18n.getDataByLanguage('pl') ?? {})) {
    for (const key of keys(i18n.getResourceBundle('pl', ns))) {
      const text = i18n.t(key, { ns, defaultValue: '' })
      checked++
      // The same word start as fixOrphans(): "iPhone’a (HEIC)" is one word, not an orphan.
      if (/(?<=^|[\s(„"'«[–—-])[aiouwz] /i.test(text)) orphans.push(`${ns}:${key}`)
    }
  }
  // Every file, the ones loaded on demand included.
  assert.lengthOf(Object.keys(i18n.getDataByLanguage('pl') ?? {}), 11)
  assert.isAbove(checked, 10)
  assert.deepEqual(orphans, [])
})
