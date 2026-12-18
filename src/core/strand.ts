// Volet du jour (étape 1 du plan « Élargir Fala à toute la langue », 17/12) : chaque leçon finit
// sa part de mots par UN bloc court qui travaille un autre volet de Nation (entrée, fluidité),
// à tour de rôle. Il remplace l'alternance Écoute éclair / Oreille portugaise : la leçon ne
// s'allonge pas. Règles tirées du rapport :
// - écoute d'histoire : seulement une histoire à ≥ 95 % de mots connus (Schmitt et al. 2011,
//   van Zeeland & Schmitt 2013) ; on entend la phrase sans texte, on choisit son sens, puis on lit ;
// - sprint de mots : fluidité = rien de nouveau (Nation), seulement des mots stables, vite ;
// - jamais de nouveaux mots dans le bloc, et il ne touche pas au planning FSRS.

import type { Item } from './types'
import type { CardRecord } from './srs'
import { coverage, type Story } from './stories'
import { shuffle, type Rng } from './rng'

export type Strand = 'ecoute' | 'oreille' | 'eclair' | 'sprint'

/** Ordre de rotation : entrée (sens), entrée (sons), fluidité (mots), fluidité (verbes). */
export const ROTATION: Strand[] = ['ecoute', 'oreille', 'sprint', 'eclair']

/** Volet de ce tour : le premier disponible à partir du tour `turn`. Null si aucun ne l'est. */
export function pickStrand(turn: number, available: (s: Strand) => boolean): Strand | null {
  const n = ROTATION.length
  for (let k = 0; k < n; k++) {
    const s = ROTATION[(((turn + k) % n) + n) % n]
    if (available(s)) return s
  }
  return null
}

// ---------- Écoute d'une histoire ----------

/** Part de mots connus pour écouter une histoire sans texte (plus haut que pour la lire). */
export const LISTEN_MIN_COVERAGE = 0.95
export const LISTEN_IN_LESSON = 2

export interface ListenQ {
  /** Phrase entendue. */
  pt: string
  /** Sa traduction (bonne réponse). */
  fr: string
  /** Trois sens proposés, dont le bon, dans le désordre. */
  choices: string[]
}

export interface ListenBlock {
  storyId: string
  title: string
  qs: ListenQ[]
}

const words = (s: string) => s.trim().split(/\s+/).length

/**
 * Histoire à écouter : la mieux couverte à ≥ 95 % (lue ou pas : réécouter une histoire connue
 * est justement de l'entrée facile), en évitant celle du jour. Trois phrases d'au moins
 * quatre mots, dans l'ordre du récit ; les faux sens viennent d'autres phrases de la même histoire.
 */
export function listenBlock(stories: Story[], known: (id: string) => boolean, rng: Rng, avoid?: string, n = LISTEN_IN_LESSON): ListenBlock | null {
  const ok = stories
    .filter((s) => s.id !== avoid)
    .map((s) => ({ s, r: coverage(s, known).ratio }))
    .filter((x) => x.r >= LISTEN_MIN_COVERAGE && x.s.sentences.filter((p) => words(p.pt) >= 4).length >= n && x.s.sentences.length >= 3)
  if (!ok.length) return null
  const best = Math.max(...ok.map((x) => x.r))
  const top = ok.filter((x) => x.r >= best - 0.02)
  const story = top[Math.floor(rng() * top.length)].s
  const long = story.sentences.map((p, i) => ({ p, i })).filter((x) => words(x.p.pt) >= 4)
  const start = Math.floor(rng() * (long.length - n + 1))
  const picked = long.slice(start, start + n)
  const qs = picked.map(({ p, i }) => {
    const others = shuffle(
      story.sentences.filter((o, j) => j !== i && o.fr.trim() && o.fr !== p.fr),
      rng,
    )
      .slice(0, 2)
      .map((o) => o.fr)
    return { pt: p.pt, fr: p.fr, choices: shuffle([p.fr, ...others], rng) }
  })
  return { storyId: story.id, title: story.title, qs }
}

// ---------- Sprint de mots ----------

/** Stabilité FSRS (jours) à partir de laquelle un mot est assez solide pour la fluidité. */
export const SPRINT_STABILITY = 10
export const SPRINT_MIN_WORDS = 8
export const SPRINT_SECONDS = 30
export const SPRINT_QUESTIONS = 20

export interface SprintQ {
  id: string
  pt: string
  fr: string
  /** Deux sens proposés, dans le désordre. */
  choices: string[]
}

/** Mots solides : appris, dernière réponse juste, stabilité FSRS suffisante, pas une forme conjuguée. */
export function stableWords(items: Item[], cards: Map<string, CardRecord>): Item[] {
  return items.filter((it) => {
    const c = cards.get(it.id)
    if (!c?.learnedAt || c.easy || c.lastCorrect === false) return false
    if (it.kind === 'forme' || it.custom) return false
    return (c.fsrs.stability ?? 0) >= SPRINT_STABILITY
  })
}

/** Questions du sprint (null si trop peu de mots solides). Le faux sens est un mot du même genre si possible. */
export function sprintQuestions(items: Item[], cards: Map<string, CardRecord>, rng: Rng, n = SPRINT_QUESTIONS): SprintQ[] | null {
  const pool = stableWords(items, cards)
  if (pool.length < SPRINT_MIN_WORDS) return null
  const order = shuffle(pool, rng)
  const qs: SprintQ[] = []
  for (let k = 0; k < n; k++) {
    const it = order[k % order.length]
    const same = pool.filter((o) => o.id !== it.id && o.kind === it.kind && o.fr !== it.fr)
    const others = same.length ? same : pool.filter((o) => o.id !== it.id && o.fr !== it.fr)
    const wrong = others[Math.floor(rng() * others.length)]
    qs.push({ id: it.id, pt: it.pt, fr: it.fr, choices: shuffle([it.fr, wrong.fr], rng) })
  }
  return qs
}
