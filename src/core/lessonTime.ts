// Durée d'une leçon : on vise un temps (≈ 5 min en moyenne, variable d'une leçon à l'autre),
// pas un nombre d'exercices. Le temps de chaque type d'exercice est mesuré sur l'historique de
// l'élève (écart entre deux réponses qui se suivent), avec des valeurs par défaut au début.

import type { Rng } from './rng'
import { SPRINT_SECONDS } from './strand'

/** Durées visées, tirées au hasard : de 3 min 30 à 6 min 30, 5 min en moyenne (demande du 18/12). */
export const LESSON_TARGETS = [210, 255, 300, 345, 390]

export function lessonTarget(rng: Rng): number {
  return LESSON_TARGETS[Math.floor(rng() * LESSON_TARGETS.length) % LESSON_TARGETS.length]
}

/** Secondes par exercice (réponse + correction + passage au suivant), avant toute mesure. */
export const DEFAULT_EX_SECONDS: Record<string, number> = {
  pt2fr: 7,
  trap: 8,
  fr2pt: 8,
  listen: 9,
  conj: 9,
  match: 20,
  cloze: 13,
  speak: 12,
  say: 13,
  image: 13,
  type: 14,
  order: 18,
  phrase: 40,
}
/** Fiche d'un nouveau mot (lire, écouter, le dire). */
export const INTRO_SECONDS = 15
/** Mesures retenues : au-delà, l'élève a fait une pause (ou il y avait un autre bloc entre les deux). */
const GAP_MIN_S = 2
const GAP_MAX_S = 120
/** Mesures nécessaires pour remplacer la valeur par défaut d'un type. */
const MIN_SAMPLES = 5

/** Exercices glissés dans la leçon (hors mots), en secondes. */
export const EXTRA_SECONDS = {
  verb: 30,
  flashPerQ: 10,
  earPerQ: 9,
  listenPerQ: 22,
  sprint: SPRINT_SECONDS + 10,
  /** Leçon Verbe : apprendre un verbe à un temps (tableau, oreille, reconstruire, réciter). */
  learn: 100,
  /** Réciter de mémoire un verbe appris un autre jour (5 formes). */
  recite: 35,
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

/**
 * Durée médiane de chaque type d'exercice, mesurée sur les réponses récentes : le temps entre
 * une réponse et la précédente (correction, passage à l'écran suivant et réflexion compris).
 */
export function measureSeconds(logs: { at: Date | string | number; exercise: string }[]): Record<string, number> {
  const sorted = logs.map((l) => ({ t: new Date(l.at).getTime(), ex: l.exercise })).sort((a, b) => a.t - b.t)
  const samples = new Map<string, number[]>()
  for (let i = 1; i < sorted.length; i++) {
    const gap = (sorted[i].t - sorted[i - 1].t) / 1000
    if (gap < GAP_MIN_S || gap > GAP_MAX_S) continue
    const l = samples.get(sorted[i].ex) ?? []
    l.push(gap)
    samples.set(sorted[i].ex, l)
  }
  const out = { ...DEFAULT_EX_SECONDS }
  for (const [ex, xs] of samples) if (xs.length >= MIN_SAMPLES) out[ex] = Math.min(90, Math.max(3, median(xs)))
  return out
}

export interface LessonCosts {
  /** Un mot déjà appris (révision, entraînement, à chaud) : en général un exercice, parfois deux. */
  review: number
  /** Un nouveau mot : sa fiche puis 3 à 4 exercices, de la reconnaissance au rappel. */
  newWord: number
  /** Surcoût d'une phrase à traduire, qui remplace l'exercice d'un mot déjà appris. */
  phraseExtra: number
}

export function lessonCosts(sec: Record<string, number> = DEFAULT_EX_SECONDS): LessonCosts {
  const s = (k: string) => sec[k] ?? DEFAULT_EX_SECONDS[k] ?? 10
  const recog = (s('pt2fr') + s('fr2pt') + s('listen')) / 3
  const recall = (s('say') + s('type') + s('image') + s('cloze')) / 4
  const oneEx = (recog + recall) / 2
  return {
    review: Math.round(oneEx * 1.25),
    newWord: Math.round(INTRO_SECONDS + recog + 2 * recall + 0.5 * oneEx),
    phraseExtra: Math.max(0, Math.round(s('phrase') - oneEx)),
  }
}

/** Budget de temps d'une leçon : durée visée, coûts mesurés, et temps déjà pris par les blocs hors mots. */
export interface LessonBudget {
  seconds: number
  costs: LessonCosts
  /** Volet du jour, question de verbe, manche de conjugaison… */
  fixed: number
}
