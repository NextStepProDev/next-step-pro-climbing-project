export type BioBlock =
  | { type: 'text'; content: string }
  | { type: 'image'; url: string; alt: string }

const IMAGE_MD_RE = /^!\[([^\]]*)\]\((.+)\)$/

/** A bio that merely starts with "[" is not our format, and rendering it as such broke the page. */
function isBioBlock(value: unknown): value is BioBlock {
  if (typeof value !== 'object' || value === null) return false
  const block = value as Record<string, unknown>
  return (block.type === 'text' && typeof block.content === 'string')
    || (block.type === 'image' && typeof block.url === 'string')
}

export function deserializeBio(bio: string): BioBlock[] {
  if (!bio.trim()) return []

  // JSON format (new)
  if (bio.trimStart().startsWith('[')) {
    try {
      const parsed = JSON.parse(bio) as unknown[]
      const blocks = parsed.filter(isBioBlock)
      if (blocks.length > 0 || parsed.length === 0) return blocks
    } catch { /* ignore parse errors, fall through to legacy */ }
  }

  // Legacy: plain text / markdown — auto-migrate to blocks
  const blocks: BioBlock[] = []
  let textBuffer: string[] = []

  const flushText = () => {
    const content = textBuffer.join('\n').trim()
    if (content) blocks.push({ type: 'text', content })
    textBuffer = []
  }

  for (const line of bio.split('\n')) {
    const match = line.trim().match(IMAGE_MD_RE)
    if (match) {
      flushText()
      blocks.push({ type: 'image', url: match[2], alt: match[1] })
    } else {
      textBuffer.push(line)
    }
  }
  flushText()
  return blocks
}

export function serializeBio(blocks: BioBlock[]): string {
  const filtered = blocks.filter(
    (b) => b.type === 'image' || (b.type === 'text' && b.content.trim()),
  )
  if (filtered.length === 0) return ''
  return JSON.stringify(filtered)
}
