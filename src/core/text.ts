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

export type MatchQuality = 'exact' | 'accents' | 'typo' | 'near' | 'wrong'

export interface MatchResult {
  ok: boolean
  quality: MatchQuality
  /** Réponse attendue la plus proche. */
  closest: string
  /** Mot proche reconnu (quality « near »), écrit correctement. */
  near?: string
}

/** Forme de comparaison souple : sans accents, sans tirets, apostrophes ni espaces. */
function loose(s: string): string {
  return stripAccents(normalize(s)).replace(/[-' ]/g, '')
}

/**
 * Distance d'édition où l'inversion de deux lettres voisines (« porblema ») ne compte
 * que pour une faute, comme une lettre en trop, en moins ou remplacée.
 */
export function editDistance(a: string, b: string): number {
  if (a === b) return 0
  const m = a.length
  const n = b.length
  if (!m) return n
  if (!n) return m
  const d: number[][] = Array.from({ length: m + 1 }, (_, i) => [i, ...Array<number>(n).fill(0)])
  for (let j = 1; j <= n; j++) d[0][j] = j
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1)
    }
  }
  return d[m][n]
}

/**
 * Nombre de petites fautes tolérées selon la longueur (lettres seulement) :
 * aucune jusqu'à 4 lettres (pão/mão, caro/cara restent distincts), puis 1, 2, 3.
 */
export function typoTolerance(length: number): number {
  if (length < 5) return 0
  if (length < 10) return 1
  if (length < 16) return 2
  return 3
}

/**
 * Compare une réponse saisie à toutes les réponses acceptées, avec indulgence :
 * accents oubliés, tirets ou espaces (lembrar-se / lembrar se) et petites fautes de frappe
 * comptent juste, avec un rappel de l'orthographe exacte.
 * `others` : autres mots du cours ; taper exactement l'un d'eux (avó au lieu de avô,
 * cara au lieu de caro) reste une erreur, ce n'est pas une faute de frappe.
 * `near` : mots proches du sens (ótimo pour fixe) : comptés justes en « presque »,
 * avec la même indulgence pour les accents et les petites fautes.
 */
export function matchAnswer(input: string, accepted: string[], others: string[] = [], near: string[] = []): MatchResult {
  const inp = normalize(input)
  const inpLoose = loose(input)
  let best: MatchResult = { ok: false, quality: 'wrong', closest: accepted[0] ?? '' }
  for (const a of accepted) if (normalize(a) === inp) return { ok: true, quality: 'exact', closest: a }
  if (!inpLoose) return best

  const nearHit = matchNear(inp, inpLoose, near)
  if (nearHit) return { ok: true, quality: 'near', closest: accepted[0] ?? '', near: nearHit }

  // Un autre mot du cours, tapé tel quel (accents compris), n'est pas une faute de frappe.
  const acceptedLoose = new Set(accepted.map(loose))
  const otherWord = others.find((o) => normalize(o) === inp && !acceptedLoose.has(loose(o)))
  if (otherWord) return best

  let bestDist = Infinity
  for (const a of accepted) {
    const exp = loose(a)
    if (!exp) continue
    if (exp === inpLoose) {
      // Seuls les accents (ou un tiret, une espace) diffèrent.
      const sameLetters = stripAccents(normalize(a)) === stripAccents(inp)
      return { ok: true, quality: sameLetters ? 'accents' : 'typo', closest: a }
    }
    const d = editDistance(inpLoose, exp)
    if (d < bestDist) {
      bestDist = d
      const ok = d <= typoTolerance(exp.length) && !others.some((o) => loose(o) === inpLoose && !acceptedLoose.has(inpLoose))
      best = { ok, quality: ok ? 'typo' : 'wrong', closest: a }
    }
  }
  if (!best.ok && near.length) {
    // Une petite faute sur un mot proche : on préfère « presque » à « faux ».
    for (const n of near) {
      const exp = loose(n)
      if (exp && editDistance(inpLoose, exp) <= typoTolerance(exp.length)) return { ok: true, quality: 'near', closest: accepted[0] ?? '', near: n }
    }
  }
  return best
}

/** Mot proche tapé tel quel, ou à un accent, un tiret ou un article près. */
function matchNear(inp: string, inpLoose: string, near: string[]): string | undefined {
  const bare = (s: string) => loose(s.replace(/[?…]/g, '').trim().replace(/^(o|a|os|as|um|uma)\s+/i, ''))
  return near.find((n) => normalize(n) === inp || loose(n) === inpLoose || bare(n) === bare(inp))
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
  // La dictée coupe ou colle parfois les mots autrement (« guarda chuva », « lembrarse ») :
  // tirets = espaces, et une phrase identique une fois les espaces retirés compte juste.
  const toWords = (s: string) => stripAccents(normalize(s)).replace(/-/g, ' ').split(' ').filter(Boolean)
  for (const a of accepted) {
    const expWords = toWords(a)
    const shown = normalize(a).replace(/-/g, ' ').split(' ').filter(Boolean)
    for (const t of transcripts) {
      if (loose(t) && loose(t) === loose(a)) return { ok: true, score: 1, words: shown.map((w) => ({ word: w, found: true })), closest: a }
      const said = toWords(t)
      const pool = [...said]
      const words: WordDiff[] = expWords.map((w, i) => {
        const idx = pool.findIndex((s) => s === w || (w.length >= 5 && levenshtein(s, w) <= 1))
        if (idx >= 0) pool.splice(idx, 1)
        return { word: shown[i] ?? w, found: idx >= 0 }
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
