// Parcours de l'accueil, façon « chemin d'unités » : chaque unité est une situation ou un thème
// (« Au restaurant », « La famille »…), découpée en leçons de LESSON_WORDS mots.
// Les unités sont calculées à partir des thèmes du catalogue : un mot ajouté au contenu
// trouve tout seul sa place. Une leçon est faite quand tous ses mots sont appris.

import type { Item } from './types'

export const LESSON_WORDS = 5
/** Au-delà, une unité est coupée en plusieurs parties (1, 2…). */
const MAX_UNIT = 20

/** Thèmes qui ne disent rien du sens : on ne s'en sert que si le mot n'a aucun autre thème. */
const GENERIC = new Set(['ma liste', 'verbes essentiels', 'adjectifs', 'mots outils', 'faux amis', 'conjugaison', 'mes mots'])

interface UnitDef {
  key: string
  title: string
  emoji: string
  themes: string[]
}

/** Ordre du parcours : d'abord se débrouiller, puis la vie de tous les jours. */
const UNITS: UnitDef[] = [
  { key: 'bonjour', title: 'Dire bonjour', emoji: '👋', themes: ['salutations', 'politesse'] },
  { key: 'comprendre', title: 'Se comprendre', emoji: '💬', themes: ['communication', 'questions'] },
  { key: 'verbes', title: 'Les verbes de tous les jours', emoji: '⚡', themes: ['verbes essentiels'] },
  { key: 'nombres', title: 'Compter', emoji: '🔢', themes: ['nombres'] },
  { key: 'discuter', title: 'Discuter', emoji: '☕', themes: ['conversation', 'liaison'] },
  { key: 'avis', title: 'Donner son avis', emoji: '🤔', themes: ['opinion', 'envie', 'obligation', 'besoin'] },
  { key: 'jours', title: 'Les jours et les mois', emoji: '📅', themes: ['jours et mois'] },
  { key: 'temps', title: 'Le temps qui passe', emoji: '⏰', themes: ['temps'] },
  { key: 'famille', title: 'La famille et les proches', emoji: '👨‍👩‍👧', themes: ['famille', 'relations'] },
  { key: 'emotions', title: 'Les émotions', emoji: '😊', themes: ['émotions'] },
  { key: 'maison', title: 'À la maison', emoji: '🏠', themes: ['maison'] },
  { key: 'restaurant', title: 'Au café et au restaurant', emoji: '🍽️', themes: ['restaurant'] },
  { key: 'manger', title: 'Manger et faire les courses', emoji: '🛒', themes: ['nourriture', 'courses'] },
  { key: 'ville', title: 'En ville', emoji: '🏙️', themes: ['ville'] },
  { key: 'transports', title: 'Se déplacer', emoji: '🚋', themes: ['transports', 'voyage'] },
  { key: 'sorties', title: 'Sortir et s’amuser', emoji: '🎉', themes: ['sorties', 'loisirs'] },
  { key: 'travail', title: 'Le travail et les études', emoji: '💼', themes: ['travail', 'études', 'technologie'] },
  { key: 'sante', title: 'Le corps et la santé', emoji: '🩺', themes: ['corps et santé', 'santé'] },
  { key: 'habits', title: 'Vêtements et couleurs', emoji: '👕', themes: ['vêtements', 'couleurs'] },
  { key: 'adjectifs', title: 'Décrire les choses', emoji: '✨', themes: ['adjectifs'] },
  { key: 'outils', title: 'Les petits mots utiles', emoji: '🧩', themes: ['mots outils'] },
  { key: 'fauxamis', title: 'Les faux amis', emoji: '⚠️', themes: ['faux amis'] },
  { key: 'conj-present', title: 'Conjuguer au présent', emoji: '🗣️', themes: ['tense:présent'] },
  { key: 'conj-passe', title: 'Raconter au passé', emoji: '📖', themes: ['tense:passé simple (pretérito perfeito)', 'tense:passé composé portugais'] },
  { key: 'conj-autres', title: 'Autres temps utiles', emoji: '🧭', themes: ['tense:*'] },
  { key: 'mes-mots', title: 'Mes mots', emoji: '📝', themes: ['mes mots'] },
  { key: 'autres', title: 'Encore quelques mots', emoji: '🎒', themes: ['*'] },
]

/** Unités découpées : les grosses unités sont réparties entre les autres pour varier. */
const SPREAD = new Set(['verbes', 'adjectifs'])

export interface Unit {
  key: string
  title: string
  emoji: string
  /** Partie (1, 2…) quand l'unité est coupée, sinon 0. */
  part: number
  words: string[]
  lessons: string[][]
}

/** Thème qui décide de l'unité d'un mot. */
function unitKeyOf(it: Item): string {
  if (it.kind === 'forme' && it.tense) {
    const t = `tense:${it.tense}`
    return (UNITS.find((u) => u.themes.includes(t)) ?? UNITS.find((u) => u.themes.includes('tense:*'))!).key
  }
  const specific = it.themes.filter((t) => !GENERIC.has(t))
  for (const t of [...specific, ...it.themes.filter((x) => GENERIC.has(x))]) {
    const u = UNITS.find((d) => d.themes.includes(t))
    if (u) return u.key
  }
  return 'autres'
}

/** Coupe une liste en leçons de LESSON_WORDS mots ; un reste de 1-2 mots rejoint la leçon d'avant. */
export function toLessons(ids: string[], size = LESSON_WORDS): string[][] {
  const out: string[][] = []
  for (let i = 0; i < ids.length; i += size) out.push(ids.slice(i, i + size))
  if (out.length > 1 && out[out.length - 1].length <= 2) out[out.length - 2].push(...out.pop()!)
  return out
}

export function buildUnits(items: Item[]): Unit[] {
  const groups = new Map<string, Item[]>()
  for (const it of [...items].sort((a, b) => a.rank - b.rank)) {
    const k = unitKeyOf(it)
    groups.set(k, [...(groups.get(k) ?? []), it])
  }
  const parts = (def: UnitDef): Unit[] => {
    const list = groups.get(def.key) ?? []
    if (!list.length) return []
    const n = Math.ceil(list.length / MAX_UNIT)
    const per = Math.ceil(list.length / n)
    return Array.from({ length: n }, (_, i) => {
      const words = list.slice(i * per, (i + 1) * per).map((x) => x.id)
      return { key: n > 1 ? `${def.key}-${i + 1}` : def.key, title: def.title, emoji: def.emoji, part: n > 1 ? i + 1 : 0, words, lessons: toLessons(words) }
    })
  }
  const main = UNITS.filter((d) => !SPREAD.has(d.key)).flatMap(parts)
  // Les parties des unités « verbes » et « adjectifs » s'intercalent : une toutes les 3 unités.
  const spread = UNITS.filter((d) => SPREAD.has(d.key)).map(parts)
  const out: Unit[] = []
  const queues = spread.map((p) => [...p])
  let turn = 0
  let boundaries = 0
  const base = (u: Unit) => u.key.replace(/-\d+$/, '')
  main.forEach((u, i) => {
    out.push(u)
    // On n'intercale qu'entre deux unités différentes (jamais entre « Discuter 1 » et « Discuter 2 »).
    const next = main[i + 1]
    if (next && base(next) === base(u)) return
    if (next?.key.startsWith('conj-')) return
    boundaries++
    if (boundaries % 2 === 0) {
      const q = queues[turn % queues.length].length ? queues[turn % queues.length] : queues.find((x) => x.length)
      if (q?.length) out.push(q.shift()!)
      turn++
    }
  })
  // Insère avant les unités de conjugaison ce qui reste des unités réparties.
  const rest = queues.flat()
  if (rest.length) {
    const at = out.findIndex((u) => u.key.startsWith('conj-'))
    out.splice(at < 0 ? out.length : at, 0, ...rest)
  }
  return out
}

export type LessonState = 'done' | 'current' | 'todo'

export interface LessonView {
  index: number
  words: string[]
  learned: number
  state: LessonState
}

export interface UnitView extends Unit {
  index: number
  done: number
  learned: number
  lessonViews: LessonView[]
}

export interface PathView {
  units: UnitView[]
  /** Unité et leçon à faire ensuite (-1 si tout est appris). */
  currentUnit: number
  currentLesson: number
}

/** État du parcours : `known` dit si un mot est appris (ou écarté comme trop facile). */
export function pathView(units: Unit[], known: (id: string) => boolean): PathView {
  let currentUnit = -1
  let currentLesson = -1
  const views = units.map((u, index) => {
    const lessonViews: LessonView[] = u.lessons.map((words, li) => {
      const learned = words.filter(known).length
      let state: LessonState = learned >= words.length ? 'done' : 'todo'
      if (state === 'todo' && currentUnit < 0) {
        currentUnit = index
        currentLesson = li
        state = 'current'
      }
      return { index: li, words, learned, state }
    })
    return { ...u, index, done: lessonViews.filter((l) => l.state === 'done').length, learned: u.words.filter(known).length, lessonViews }
  })
  return { units: views, currentUnit, currentLesson }
}

/** Prochains mots à apprendre en suivant le parcours (pour « encore 5 mots » en fin de séance). */
export function nextPathWords(units: Unit[], known: (id: string) => boolean, n: number): string[] {
  const out: string[] = []
  for (const u of units) for (const id of u.words) if (out.length < n && !known(id)) out.push(id)
  return out
}
