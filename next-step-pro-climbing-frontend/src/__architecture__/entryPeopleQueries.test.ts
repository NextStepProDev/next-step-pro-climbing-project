import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join, relative } from 'node:path'

/**
 * The people of one slot or event must never stand in for another's.
 *
 * `main.tsx` keeps the previous answer on screen while the next one loads. That suits a paged list
 * and is wrong for "who is invited here": opening slot B right after slot A showed A's invitees, and
 * saving B then wrote them onto it. So each such query opts out by name, and every host remounts the
 * modal per entry, which also drops the half-filled form and the last error.
 */

const SRC = join(__dirname, '..')

const sources = readdirSync(SRC, { recursive: true, encoding: 'utf8' })
  .filter((file) => file.endsWith('.tsx') && !file.endsWith('.test.tsx'))
  .map((file) => ({ file: relative(SRC, join(SRC, file)), text: readFileSync(join(SRC, file), 'utf8') }))

/** Each `useQuery({ … })` call about one entry's people, up to its closing brace. */
const peopleQueries = sources.flatMap(({ file, text }) =>
  [...text.matchAll(/useQuery\(\{\n([\s\S]*?)\n\s*\}\)/g)]
    .map((match) => match[1])
    .filter((body) => /queryKey: \[[^\]]*['"](slotInvites|eventInvites|participants)['"]/.test(body))
    .map((body) => ({ file, body })))

const hosts = sources.flatMap(({ file, text }) =>
  [...text.matchAll(/<(SlotDetailModal|EventSignupModal)\n([\s\S]*?)\/>/g)].map((match) => ({ file, props: match[2] })))

describe('queries about one entry’s people', () => {
  it('should find what it guards', () => {
    expect(peopleQueries.length).toBeGreaterThanOrEqual(6)
    expect(hosts.length).toBeGreaterThanOrEqual(5)
  })

  it('should not borrow the previous entry’s answer', () => {
    expect(peopleQueries.filter(({ body }) => !body.includes('placeholderData: undefined'))).toEqual([])
  })

  it('should live in a modal that is remounted per entry', () => {
    expect(hosts.filter(({ props }) => !/^\s*key=\{/m.test(props))).toEqual([])
  })
})
