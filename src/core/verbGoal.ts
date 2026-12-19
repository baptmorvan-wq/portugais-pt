// Leçons à objectif (demande de Baptiste, 19/12) : chaque leçon a un objectif annoncé par Sardi.
// Leçon « Verbe » : un verbe à un temps est appris (tableau, oreille, reconstruire, réciter) AVANT
// toute pratique dans des phrases ; le lendemain, on le récite de mémoire ; ensuite seulement, il
// revient dans les questions « Réponds ». Aucune pratique sur une forme pas encore apprise.
import { cardIdFor } from './verbDrill'
import type { VerbData, VerbEntry } from './verbs'
import type { CardRecord } from './srs'
import { FP, I, P, PS } from './lessonVerbs'

/** Ordre des temps : ce qu'on entend le plus en pt-PT d'abord. */
export const GOAL_TENSES = [P, PS, FP, I]

export interface VerbPair {
  inf: string
  tense: string
}

export type LessonGoal = ({ kind: 'verb' } & VerbPair) | { kind: 'words'; n: number } | { kind: 'review' } | { kind: 'listen' }
export type GoalKind = LessonGoal['kind']

/** Nouveaux mots d'une leçon « Mots » (les leçons Verbe n'en ont pas). */
export const GOAL_NEW_WORDS = 4
/** Verbes à réciter au plus par leçon (appris la veille ou avant). */
export const RECITE_MAX = 2

/** Les 5 formes d'un verbe à un temps (futur proche : présent de « ir » + infinitif). */
export function pairForms(data: VerbData, v: VerbEntry, tense: string): string[] | null {
  const direct = v.tenses[tense]
  if (direct) return direct.every(Boolean) ? direct : null
  if (tense === FP) {
    const ir = data.verbs.ir?.tenses[P]
    return ir ? ir.map((f) => `${f} ${v.inf}`) : null
  }
  return null
}

/** Cartes des 5 personnes (une carte « motif » vaut pour tout un groupe de verbes réguliers). */
export function pairCells(data: VerbData, pair: VerbPair): string[] {
  const v = data.verbs[pair.inf]
  if (!v || !pairForms(data, v, pair.tense)) return []
  return [0, 1, 2, 3, 4].map((p) => cardIdFor(v, pair.tense, p, data).id)
}

function localDay(d: Date | string | number): string {
  const x = new Date(d)
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`
}

/** Forme retrouvée un autre jour que celui où elle a été apprise : prête pour la pratique. */
export function cellReady(c: CardRecord | undefined): boolean {
  if (!c) return false
  if (!c.okDays) return c.correct >= 2
  const first = localDay(c.introducedAt)
  return c.okDays.some((d) => d !== first)
}

export type PairState = 'nouveau' | 'appris' | 'pret'

/** Appris : les 5 formes ont été vues (leçon Verbe ou onglet). Prêt : récitées après une nuit. */
export function pairState(data: VerbData, pair: VerbPair, cards: Map<string, CardRecord>): PairState {
  const cells = pairCells(data, pair)
  if (!cells.length || !cells.every((id) => cards.has(id))) return 'nouveau'
  return cells.every((id) => cellReady(cards.get(id))) ? 'pret' : 'appris'
}

/** Tous les couples verbe × temps possibles, temps par temps, verbes les plus courants d'abord. */
export function allPairs(data: VerbData, known: string[]): VerbPair[] {
  const out: VerbPair[] = []
  for (const tense of GOAL_TENSES)
    for (const inf of known) {
      const v = data.verbs[inf]
      if (v && pairForms(data, v, tense)) out.push({ inf, tense })
    }
  return out
}

/** Le prochain verbe à apprendre : le premier couple dont une forme n'a jamais été vue. */
export function nextVerbPair(data: VerbData, known: string[], cards: Map<string, CardRecord>): VerbPair | null {
  return allPairs(data, known).find((p) => pairState(data, p, cards) === 'nouveau') ?? null
}

/** Couples appris un autre jour et pas encore récités de mémoire (après une nuit). */
export function recitePairs(data: VerbData, known: string[], cards: Map<string, CardRecord>, now = new Date()): VerbPair[] {
  const today = localDay(now)
  const out: VerbPair[] = []
  const seenCells = new Set<string>()
  for (const p of allPairs(data, known)) {
    if (out.length >= RECITE_MAX) break
    if (pairState(data, p, cards) !== 'appris') continue
    const cells = pairCells(data, p)
    // Une nuit est passée depuis la forme la plus récente, et ces formes ne sont pas déjà récitées.
    if (cells.some((id) => localDay(cards.get(id)!.introducedAt) === today)) continue
    const todo = cells.filter((id) => !cellReady(cards.get(id)))
    if (!todo.length || todo.every((id) => seenCells.has(id))) continue
    todo.forEach((id) => seenCells.add(id))
    out.push(p)
  }
  return out
}

/** Cartes qu'on peut pratiquer dans des phrases : celles des couples prêts. */
export function practiceCells(data: VerbData, known: string[], cards: Map<string, CardRecord>): Set<string> {
  const out = new Set<string>()
  for (const p of allPairs(data, known)) if (pairState(data, p, cards) === 'pret') pairCells(data, p).forEach((id) => out.add(id))
  return out
}

/** Au-delà de ce nombre de mots à revoir, la leçon devient une leçon Révision (rattraper avant d'apprendre). */
export const REVIEW_HEAVY = 20

export interface GoalOptions {
  /** Prochain couple verbe × temps à apprendre (null : rien de neuf). */
  verb: VerbPair | null
  /** Nouveaux mots encore permis aujourd'hui (plafond du jour). */
  newWords: number
  /** Mots à revoir aujourd'hui. */
  due: number
  /** Leçon Écoute possible : du contenu à écouter et pas encore faite aujourd'hui. */
  listen: boolean
}

/** Objectifs possibles maintenant, dans l'ordre où « Changer » les propose. */
export function goalChoices(o: GoalOptions): LessonGoal[] {
  const out: LessonGoal[] = []
  if (o.verb) out.push({ kind: 'verb', ...o.verb })
  if (o.newWords > 0) out.push({ kind: 'words', n: Math.min(GOAL_NEW_WORDS, o.newWords) })
  out.push({ kind: 'review' })
  if (o.listen) out.push({ kind: 'listen' })
  return out
}

/**
 * Objectif de la prochaine leçon, à tour de rôle (le tour avance à chaque leçon) : verbe, mots,
 * verbe, écoute (une fois par jour)… Beaucoup de révisions en retard : leçon Révision d'abord.
 * Plafond de mots atteint : écoute si elle reste, sinon révision. `pick` : objectif choisi avec
 * « Changer », gardé s'il est encore possible.
 */
export function pickGoal(turn: number, o: GoalOptions, pick?: GoalKind | null): LessonGoal {
  const choices = goalChoices(o)
  const chosen = pick ? choices.find((g) => g.kind === pick) : undefined
  if (chosen) return chosen
  if (o.due >= REVIEW_HEAVY) return { kind: 'review' }
  if (turn % 2 === 0 && o.verb) return { kind: 'verb', ...o.verb }
  if (turn % 4 === 3 && o.listen) return { kind: 'listen' }
  if (o.newWords > 0) return { kind: 'words', n: Math.min(GOAL_NEW_WORDS, o.newWords) }
  if (o.listen) return { kind: 'listen' }
  return { kind: 'review' }
}

/** Objectif choisi avec « Changer » pour la prochaine leçon (effacé quand elle commence). */
export const GOAL_PICK_KEY = 'fala.goalPick'
export function goalPick(): GoalKind | null {
  const v = localStorage.getItem(GOAL_PICK_KEY)
  return v === 'verb' || v === 'words' || v === 'review' || v === 'listen' ? v : null
}
export function setGoalPick(k: GoalKind | null): void {
  if (k) localStorage.setItem(GOAL_PICK_KEY, k)
  else localStorage.removeItem(GOAL_PICK_KEY)
}

/** Jour (clé locale) de la dernière leçon Écoute : une par jour. */
export const LISTEN_DAY_KEY = 'fala.listenDay'

export const GOAL_TURN_KEY = 'fala.goalTurn'

export function goalTurn(): number {
  return Number(localStorage.getItem(GOAL_TURN_KEY) ?? '0') || 0
}
export function advanceGoalTurn(): void {
  localStorage.setItem(GOAL_TURN_KEY, String(goalTurn() + 1))
}
