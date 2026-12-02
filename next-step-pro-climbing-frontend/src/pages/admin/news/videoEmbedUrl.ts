// Normalizes a raw URL (YouTube/Instagram) to an embed URL — identical logic to the backend
export function normalizeVideoUrlForPreview(url: string): string | undefined {
  const s = url.trim()
  let m = s.match(/(?:youtube\.com\/watch\?(?:.*&)?v=|youtu\.be\/)([\w-]{11})/)
  if (m) return `https://www.youtube.com/embed/${m[1]}`
  m = s.match(/youtube\.com\/shorts\/([\w-]{11})/)
  if (m) return `https://www.youtube.com/embed/${m[1]}`
  m = s.match(/instagram\.com\/reel\/([\w-]+)/)
  if (m) return `https://www.instagram.com/reel/${m[1]}/embed/`
  m = s.match(/instagram\.com\/p\/([\w-]+)/)
  if (m) return `https://www.instagram.com/p/${m[1]}/embed/`
  return s || undefined
}
