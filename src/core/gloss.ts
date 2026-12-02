// Glossaire mot à mot : portugais (minuscules) → sens en français dans les exemples.
let glossary: Record<string, string> = {}

export function setGlossary(g: Record<string, string>) {
  glossary = g
}

/** Découpe une phrase en mots (avec traits d'union) et séparateurs. */
export function splitWords(text: string): { t: string; word: boolean }[] {
  const out: { t: string; word: boolean }[] = []
  const re = /[\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)*/gu
  let last = 0
  for (const m of text.matchAll(re)) {
    if (m.index! > last) out.push({ t: text.slice(last, m.index), word: false })
    out.push({ t: m[0], word: true })
    last = m.index! + m[0].length
  }
  if (last < text.length) out.push({ t: text.slice(last), word: false })
  return out
}

export function glossOf(word: string): string | null {
  const w = word.toLowerCase()
  if (glossary[w]) return glossary[w]
  if (w.includes('-')) {
    const parts = w.split('-').map((p) => glossary[p])
    if (parts.every(Boolean)) return parts.join(' + ')
  }
  return null
}
