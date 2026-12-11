// Indice progressif de l'exercice « Écrire » (mot donné en français, à taper en portugais).
//
// Pourquoi un indice, et lequel (11/12, rapport « Comment le cerveau apprend les mots ») :
// - C'est l'effort de rappel qui fait retenir : plus on aide, moins on retient (Carpenter & DeLosh 2006).
//   L'indice ne donne donc jamais le mot : au plus un tiers des lettres, révélées une à une.
// - Quand le mot est « sur le bout de la langue », des lettres dévoilées petit à petit font
//   retrouver le mot soi-même, et on le retient mieux que si on le voit d'un coup (Finn & Metcalfe 2010).
//   Les premières lettres sont l'indice le plus fort pour faire remonter un mot (Brown & McNeill 1966).
// - Quand on n'a aucune idée, un indice fait seulement deviner : « Je ne sais pas » reste là pour ça.
//
// Chaque mot a son propre plan d'indices, selon sa forme :
// - l'article (o, a, um…) et le « -se » des verbes pronominaux sont de la structure, pas le mot à
//   retrouver : ils apparaissent dès le premier indice, sans compter comme une lettre ;
// - mots courts : une seule lettre (3 à 5 lettres), aucun indice pour 1 ou 2 lettres (ce serait le mot) ;
// - expressions : d'abord la 1re lettre du 1er mot (on voit aussi combien de mots il y a),
//   puis l'initiale des autres mots ;
// - mots transparents (proches du français) : le début est déjà donné par le français, l'indice
//   montre la fin, là où le portugais diffère (-ção, -dade, -mente…) ;
// - mots jumeaux (pão / pau, avó / avô) : la lettre qui les distingue n'est jamais dévoilée.
import type { Item } from './types'
import { stripAccents } from './text'
import { areTwins } from './twins'
import { isTransparent } from './transparent'

/** Une case du motif affiché : lettre visible, lettre cachée, ou séparateur (espace, tiret, ?). */
export type HintCell = { ch: string; shown: boolean; letter: boolean }

export interface HintPlan {
  /** Motif après k indices (k = 1..max) : steps[k - 1]. */
  steps: HintCell[][]
  /** Nombre d'indices possibles pour ce mot (0 = pas d'indice, seulement « Je ne sais pas »). */
  max: number
}

/** Jamais plus de 3 indices : au-delà, on ne retrouve plus, on devine. */
export const MAX_HINTS = 3

const ARTICLES = new Set(['o', 'a', 'os', 'as', 'um', 'uma'])
const LETTER = /\p{L}/u

/** Lettres que l'indice peut dévoiler, avec leur position dans le texte. */
interface Slot {
  /** Index dans le texte complet. */
  at: number
  /** Numéro du mot (0 = premier mot à retrouver). */
  word: number
  /** Rang de la lettre dans son mot. */
  rank: number
  /** Rang depuis la fin du mot (0 = dernière lettre). */
  fromEnd: number
}

/** Position (dans le mot sans article) de la lettre qui distingue deux jumeaux, ou -1. */
function twinDiff(a: string, b: string): number {
  const x = stripAccents(a.toLowerCase())
  const y = stripAccents(b.toLowerCase())
  const n = Math.min(x.length, y.length)
  for (let i = 0; i < n; i++) if (x[i] !== y[i]) return i
  // Accent seul (avó / avô) : la lettre accentuée.
  const ax = a.toLowerCase()
  const ay = b.toLowerCase()
  for (let i = 0; i < Math.min(ax.length, ay.length); i++) if (ax[i] !== ay[i]) return i
  return n
}

function core(pt: string): string {
  return pt.toLowerCase().replace(/^(o|a|os|as|um|uma)\s+/, '').trim()
}

/** Nombre maximal de lettres dévoilées : un tiers au plus, et jamais un mot de 1 ou 2 lettres. */
export function letterBudget(letters: number): number {
  if (letters <= 2) return 0
  return Math.max(1, Math.floor(letters / 3))
}

/**
 * Plan d'indices d'un mot. `pool` : les autres mots du cours (pour repérer les jumeaux).
 * Le plan est déterministe : même mot, mêmes indices.
 */
export function hintPlan(item: Pick<Item, 'id' | 'pt' | 'fr' | 'kind'>, pool: Pick<Item, 'id' | 'pt'>[] = []): HintPlan {
  const text = item.pt.replace(/[?…!.]+$/u, '').trim()
  const chars = [...text]

  // Découpe en mots, en repérant l'article d'un nom et le « -se » d'un verbe pronominal.
  const structural = new Set<number>()
  const words: { start: number; end: number }[] = []
  let i = 0
  while (i < chars.length) {
    if (!LETTER.test(chars[i])) {
      i++
      continue
    }
    let j = i
    while (j < chars.length && LETTER.test(chars[j])) j++
    words.push({ start: i, end: j })
    i = j
  }
  const firstWord = words[0] ? chars.slice(words[0].start, words[0].end).join('').toLowerCase() : ''
  if (item.kind === 'nom' && words.length > 1 && ARTICLES.has(firstWord)) {
    for (let k = words[0].start; k < words[0].end; k++) structural.add(k)
    words.shift()
  }
  if (item.kind === 'verbe' && words.length > 1) {
    const last = words[words.length - 1]
    const w = chars.slice(last.start, last.end).join('').toLowerCase()
    if (w === 'se' && chars[last.start - 1] === '-') {
      for (let k = last.start - 1; k < last.end; k++) structural.add(k)
      words.pop()
    }
  }

  const slots: Slot[] = []
  words.forEach((w, wi) => {
    for (let k = w.start; k < w.end; k++) slots.push({ at: k, word: wi, rank: k - w.start, fromEnd: w.end - 1 - k })
  })
  const budget = letterBudget(slots.length)
  if (!budget) return { steps: [], max: 0 }

  // Jumeaux : la lettre qui les distingue reste cachée.
  const protect = new Set<number>()
  const mine = core(text)
  for (const o of pool) {
    if (o.id === item.id || !areTwins(o.pt, item.pt)) continue
    const d = twinDiff(mine, core(o.pt))
    // Même mot (verbe et nom « jantar ») ou initiale différente (ser / ter, certo / perto) :
    // l'initiale est la lettre qu'on cherche à retrouver, pas une confusion de forme. On ne protège
    // que les différences à l'intérieur du mot (pão / pau, avó / avô, bom / bem).
    if (d <= 0 || d >= [...mine].length) continue
    const offset = words[0]?.start ?? 0
    // Position dans le texte complet (le mot sans article commence au premier mot à retrouver).
    let seen = 0
    for (let k = offset; k < chars.length; k++) {
      if (seen === d) {
        protect.add(k)
        break
      }
      seen++
    }
  }

  // Ordre de dévoilement : chaque indice dévoile un groupe de lettres (souvent une seule).
  const free = slots.filter((sl) => !protect.has(sl.at))
  const groups: Slot[][] = []
  if (words.length > 1) {
    // Expression : initiale du 1er mot (on voit aussi combien de mots il y a),
    // puis les initiales des autres mots (sauf les mots d'une lettre, qui seraient donnés),
    // puis la 2e lettre du 1er mot.
    const len = (w: number) => words[w].end - words[w].start
    const initials = free.filter((sl) => sl.rank === 0 && (sl.word === 0 || len(sl.word) > 1))
    groups.push(initials.slice(0, 1), initials.slice(1), free.filter((sl) => sl.word === 0 && sl.rank === 1))
  } else {
    // Un seul mot : lettres à la suite depuis le début (l'indice le plus fort pour retrouver un mot).
    // Mot proche du français : depuis la fin, car le début est déjà donné par le français et
    // c'est la fin qui diffère (-ção, -dade, -vel…).
    // On s'arrête avant la lettre qui distingue un jumeau.
    const transparent = isTransparent(item)
    if (transparent && item.kind === 'verbe') {
      // Verbe proche du français (préférer → preferir) : la vraie question est le groupe,
      // -ar, -er ou -ir. Un seul indice, qui le montre.
      const end = slots.filter((sl) => sl.fromEnd <= 1 && !protect.has(sl.at))
      if (end.length === 2) groups.push(end)
    }
    const seq = transparent ? (item.kind === 'verbe' ? [] : [...slots].sort((a, b) => a.fromEnd - b.fromEnd)) : slots
    for (const sl of seq) {
      if (protect.has(sl.at)) break
      groups.push([sl])
    }
  }

  const steps: HintCell[][] = []
  const shown = new Set<number>()
  for (const g of groups) {
    if (steps.length >= MAX_HINTS) break
    const add = g.filter((sl) => !shown.has(sl.at)).slice(0, budget - shown.size)
    if (!add.length) break
    for (const sl of add) shown.add(sl.at)
    steps.push(
      chars.map((ch, idx) => {
        if (!LETTER.test(ch)) return { ch, shown: true, letter: false }
        return { ch, shown: structural.has(idx) || shown.has(idx), letter: !structural.has(idx) }
      }),
    )
    if (shown.size >= budget) break
  }
  const max = steps.length
  return { steps, max }
}

/** Indices utilisés → effet sur la mémoire du mot. */
export type HintLevel = 'none' | 'light' | 'heavy'

/**
 * Un indice : le mot est retrouvé, mais pas su. Il revient dans la séance et plus tôt les jours suivants
 * (note « Difficile »). Deux indices ou plus : le mot n'était pas là, il compte comme à revoir (« À revoir »).
 */
export function hintLevel(hints: number): HintLevel {
  return hints <= 0 ? 'none' : hints === 1 ? 'light' : 'heavy'
}

/** Pastéis gagnés pour une bonne réponse, selon les indices (10 sans aide). */
export function hintPoints(hints: number): number {
  return hints <= 0 ? 10 : hints === 1 ? 5 : 2
}

/** Texte du motif, pour les lecteurs d'écran et les tests (lettres cachées = « _ »). */
export function hintText(cells: HintCell[]): string {
  return cells.map((c) => (c.shown ? c.ch : '_')).join('')
}
