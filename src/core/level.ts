// Repère « Mon niveau » : où en est l'élève, à peu près, sur A1 · A2 · A2+ · B1 · B1+.
//
// Trois mesures, chacune ramenée sur la même échelle (0 = A1, 1 = A2, 2 = A2+, 3 = B1, 4 = B1+) :
// - vocabulaire : nombre de mots connus, comparé aux repères de Milton & Alexiou (2009) pour le
//   français langue étrangère, mesurés avec un test oui/non sur les 5 000 mots les plus fréquents
//   (A1 ≈ 1 160, A2 ≈ 1 650, B1 ≈ 2 420, B2 ≈ 2 630). A2+ et B1+ sont pris à mi-chemin.
//   Mots connus = le plus grand de « ce que Fala a vérifié » et « le test éclair ».
// - conjugaison : temps acquis dans la section Verbes, rangés par niveau selon le Referencial Camões.
// - compréhension (affichée, hors calcul) : part des mots d'une conversation courante déjà connus.
// Le niveau affiché pèse le vocabulaire aux deux tiers et la conjugaison au tiers.
import type { CardRecord } from './srs'
import type { MemoryState } from './memory'
import type { VerbData } from './verbs'
import { allUnits, cardState, unitCardIds } from './units'

export const LEVELS = ['A1', 'A2', 'A2+', 'B1', 'B1+'] as const
export type LevelName = (typeof LEVELS)[number]

/** Mots connus typiques de chaque palier (0 = début de l'A1). */
export const VOCAB_STEPS: [number, number][] = [
  [0, 0],
  [1160, 0.6],
  [1650, 1],
  [2036, 2],
  [2422, 3],
  [2526, 4],
  [2630, 5],
]

/** Temps à acquérir pour passer chaque palier (Referencial Camões PLE). */
export const CONJ_STEPS: { to: LevelName; tenses: string[] }[] = [
  { to: 'A2', tenses: ['Présent', 'Futur proche (ir + infinitif)', 'En cours (estar a + infinitif)'] },
  { to: 'A2+', tenses: ['Passé (pretérito perfeito)'] },
  { to: 'B1', tenses: ['Imparfait', 'Impératif'] },
  { to: 'B1+', tenses: ['Subjonctif futur'] },
]

/** Mots-outils (o, de, que…) comptés d'office comme connus dans le total. */
export const FREE_WORDS = 100

export interface LevelData {
  free: number
  /** Ids du catalogue séparés par « | » → part des mots d'une conversation. */
  items: Record<string, number>
  bands: { from: number; to: number; share: number; words: string[] }[]
  pseudo: string[]
}

export interface TestResult {
  at: string
  /** Part de « je connais » corrigée, par tranche de fréquence. */
  rates: number[]
  /** Part de faux mots dits connus. */
  falseAlarm: number
  /** Mots estimés connus (sur les 5 000 plus fréquents). */
  words: number
}

export interface Gauge {
  /** Position sur l'échelle (0 = A1 … 4 = B1+, 5 = au-delà). */
  pos: number
  level: LevelName
}

export interface LevelReport {
  overall: Gauge
  vocab: Gauge & { words: number; fala: number; test: number | null; next: { level: LevelName; words: number } | null }
  conj: Gauge & { tenses: { name: string; to: LevelName; ratio: number }[] }
  /** Part des mots d'une conversation courante déjà connus (0–1). */
  coverage: number
  test: TestResult | null
}

const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x))

export function levelOf(pos: number): LevelName {
  return LEVELS[clamp(Math.floor(pos + 1e-9), 0, LEVELS.length - 1)]
}

export function vocabPos(words: number): number {
  for (let i = 1; i < VOCAB_STEPS.length; i++) {
    const [w0, p0] = VOCAB_STEPS[i - 1]
    const [w1, p1] = VOCAB_STEPS[i]
    if (words <= w1) return p0 + ((words - w0) / (w1 - w0)) * (p1 - p0)
  }
  return VOCAB_STEPS[VOCAB_STEPS.length - 1][1]
}

/** Mots qu'il faut connaître pour atteindre la position `pos`. */
export function wordsFor(pos: number): number {
  for (let i = 1; i < VOCAB_STEPS.length; i++) {
    const [w0, p0] = VOCAB_STEPS[i - 1]
    const [w1, p1] = VOCAB_STEPS[i]
    if (pos <= p1) return Math.round(w0 + ((pos - p0) / (p1 - p0)) * (w1 - w0))
  }
  return VOCAB_STEPS[VOCAB_STEPS.length - 1][0]
}

/** Poids d'un mot du catalogue : retenu (long terme, maîtrisé, déjà connu) = 1, en cours = ½. */
export function wordWeight(c: CardRecord | undefined, m: MemoryState | undefined): number {
  if (!c) return 0
  if (c.known) return 1
  if (!c.learnedAt) return 0
  return m && (m.level === 'long' || m.level === 'maitrise') ? 1 : 0.5
}

/** Mots connus d'après Fala : mots-outils + mots du catalogue pondérés (`valid` écarte les formes conjuguées et les cartes de verbes). */
export function falaWords(cards: Map<string, CardRecord>, memory: Map<string, MemoryState>, valid: (id: string) => boolean): number {
  let n = 0
  for (const c of cards.values()) if (valid(c.id)) n += wordWeight(c, memory.get(c.id))
  return Math.round(FREE_WORDS + n)
}

/**
 * Corrige le « je connais » par les faux mots dits connus (formule de Meara : (h − f) / (1 − f)),
 * puis estime le nombre de mots connus sur les 5 000 plus fréquents.
 */
export function scoreTest(answers: { band: number; yes: boolean }[], pseudoYes: number, pseudoTotal: number, data: LevelData, now = new Date()): TestResult {
  const f = pseudoTotal ? pseudoYes / pseudoTotal : 0
  const rates = data.bands.map((_, i) => {
    const a = answers.filter((x) => x.band === i)
    if (!a.length) return 0
    const h = a.filter((x) => x.yes).length / a.length
    return f >= 1 ? 0 : clamp((h - f) / (1 - f), 0, 1)
  })
  const words = Math.round(data.bands.reduce((s, b, i) => s + (b.to - b.from) * rates[i], 0))
  return { at: now.toISOString(), rates, falseAlarm: f, words }
}

/** Part des mots d'une conversation déjà connus : d'après Fala, et d'après le test. */
export function coverage(data: LevelData, weight: (id: string) => number, test: TestResult | null): number {
  let fala = data.free
  for (const [key, share] of Object.entries(data.items)) {
    const w = Math.max(...key.split('|').map(weight))
    fala += share * Math.min(1, w)
  }
  const fromTest = test ? data.free + data.bands.reduce((s, b, i) => s + b.share * (test.rates[i] ?? 0), 0) : 0
  return Math.max(fala, fromTest)
}

/** Part acquise de chaque temps (cartes acquises ou solides parmi toutes celles de ses unités). */
export function tenseRatios(data: VerbData, cards: Map<string, CardRecord>): Map<string, number> {
  const tot = new Map<string, number>()
  const ok = new Map<string, number>()
  for (const u of allUnits(data)) {
    for (const id of unitCardIds(u, data)) {
      tot.set(u.tense, (tot.get(u.tense) ?? 0) + 1)
      const s = cardState(cards.get(id))
      if (s === 'acquis' || s === 'solide') ok.set(u.tense, (ok.get(u.tense) ?? 0) + 1)
    }
  }
  const r = new Map<string, number>()
  for (const [t, n] of tot) r.set(t, n ? (ok.get(t) ?? 0) / n : 0)
  return r
}

export function conjPos(ratios: Map<string, number>): number {
  let pos = 0
  for (const step of CONJ_STEPS) {
    const rs = step.tenses.map((t) => ratios.get(t) ?? 0)
    pos += rs.reduce((a, b) => a + b, 0) / rs.length
  }
  return pos
}

export function levelReport(args: {
  data: LevelData
  cards: Map<string, CardRecord>
  memory: Map<string, MemoryState>
  valid: (id: string) => boolean
  verbs: VerbData | null
  test: TestResult | null
}): LevelReport {
  const { data, cards, memory, valid, verbs, test } = args
  const fala = falaWords(cards, memory, valid)
  const words = Math.max(fala, test?.words ?? 0)
  const vp = vocabPos(words)
  const ratios = verbs ? tenseRatios(verbs, cards) : new Map<string, number>()
  const cp = conjPos(ratios)
  const pos = (2 * vp + cp) / 3
  const nextPos = Math.floor(vp + 1e-9) + 1
  const weight = (id: string) => wordWeight(cards.get(id), memory.get(id))
  return {
    overall: { pos, level: levelOf(pos) },
    vocab: {
      pos: vp,
      level: levelOf(vp),
      words,
      fala,
      test: test?.words ?? null,
      next: nextPos < LEVELS.length ? { level: LEVELS[nextPos], words: Math.max(0, wordsFor(nextPos) - words) } : null,
    },
    conj: {
      pos: cp,
      level: levelOf(cp),
      tenses: CONJ_STEPS.flatMap((s) => s.tenses.map((name) => ({ name, to: s.to, ratio: ratios.get(name) ?? 0 }))),
    },
    coverage: coverage(data, weight, test),
    test,
  }
}

/** Tirage du test éclair : `perBand` vrais mots par tranche + `pseudo` faux mots, mélangés. */
export function drawTest(data: LevelData, rng: () => number, perBand = 9, pseudo = 14): { w: string; band: number }[] {
  const pick = <T,>(xs: T[], n: number) => {
    const a = [...xs]
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1))
      ;[a[i], a[j]] = [a[j], a[i]]
    }
    return a.slice(0, n)
  }
  const items = [
    ...data.bands.flatMap((b, i) => pick(b.words, perBand).map((w) => ({ w, band: i }))),
    ...pick(data.pseudo, pseudo).map((w) => ({ w, band: -1 })),
  ]
  return pick(items, items.length)
}

/** Le test est à refaire après 6 semaines. */
export const RETEST_DAYS = 42
export function testDue(t: TestResult | null, now = new Date()): boolean {
  return !t || now.getTime() - new Date(t.at).getTime() > RETEST_DAYS * 864e5
}
