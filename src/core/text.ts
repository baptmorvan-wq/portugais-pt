// Comparaison tolérante des réponses (clavier et voix).

export function stripAccents(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '')
}

/** Minuscules, sans ponctuation, espaces normalisés (accents conservés). */
export function normalize(s: string): string {
  return s
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[.,;:!?¿¡«»"“”…–—]/g, ' ')
    .replace(/[’']/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
}

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0
  const m = a.length
  const n = b.length
  if (!m) return n
  if (!n) return m
  let prev = Array.from({ length: n + 1 }, (_, j) => j)
  for (let i = 1; i <= m; i++) {
    const cur = [i]
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    }
    prev = cur
  }
  return prev[n]
}

export type MatchQuality = 'exact' | 'accents' | 'typo' | 'wrong'

export interface MatchResult {
  ok: boolean
  quality: MatchQuality
  /** Réponse attendue la plus proche. */
  closest: string
}

/** Compare une réponse saisie à toutes les réponses acceptées. */
export function matchAnswer(input: string, accepted: string[]): MatchResult {
  const inp = normalize(input)
  let best: MatchResult = { ok: false, quality: 'wrong', closest: accepted[0] ?? '' }
  let bestDist = Infinity
  for (const a of accepted) {
    const exp = normalize(a)
    if (inp === exp) return { ok: true, quality: 'exact', closest: a }
    const d = levenshtein(stripAccents(inp), stripAccents(exp))
    if (d === 0) {
      best = { ok: true, quality: 'accents', closest: a }
      bestDist = -1
      continue
    }
    if (d < bestDist) {
      bestDist = d
      const tolerance = exp.length >= 5 ? 1 : 0
      best = d <= tolerance ? { ok: true, quality: 'typo', closest: a } : { ok: false, quality: 'wrong', closest: a }
    }
  }
  return best
}

export interface WordDiff {
  word: string
  found: boolean
}

export interface SpeechResult {
  ok: boolean
  /** Part des mots attendus reconnus (0..1). */
  score: number
  words: WordDiff[]
  closest: string
}

/**
 * Compare la transcription de la reconnaissance vocale avec les réponses
 * acceptées, mot par mot, sans tenir compte des accents. Cela vérifie les
 * mots reconnus, pas l'accent.
 */
export function compareSpeech(transcripts: string[], accepted: string[]): SpeechResult {
  let best: SpeechResult = { ok: false, score: 0, words: [], closest: accepted[0] ?? '' }
  for (const a of accepted) {
    const expWords = stripAccents(normalize(a)).split(' ').filter(Boolean)
    for (const t of transcripts) {
      const said = stripAccents(normalize(t)).split(' ').filter(Boolean)
      const pool = [...said]
      const words: WordDiff[] = expWords.map((w, i) => {
        const idx = pool.findIndex((s) => s === w || (w.length >= 5 && levenshtein(s, w) <= 1))
        if (idx >= 0) pool.splice(idx, 1)
        return { word: normalize(a).split(' ').filter(Boolean)[i] ?? w, found: idx >= 0 }
      })
      const score = expWords.length ? words.filter((w) => w.found).length / expWords.length : 0
      if (score > best.score) best = { ok: score >= 0.8, score, words, closest: a }
    }
  }
  if (!best.words.length && accepted[0]) {
    best.words = normalize(accepted[0]).split(' ').map((w) => ({ word: w, found: false }))
  }
  return best
}

/** Mots d'une phrase pour l'exercice « remettre dans l'ordre ». */
export function tokenize(sentence: string): string[] {
  return sentence.replace(/[.!?…]+$/u, '').split(/\s+/).filter(Boolean)
}

/** Hash stable (FNV-1a) utilisé pour nommer les fichiers audio. */
export function hashText(s: string): string {
  let h = 0x811c9dc5
  const str = s.trim()
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0).toString(16).padStart(8, '0')
}
