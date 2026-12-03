// Répétition espacée : FSRS (ts-fsrs 5.x) adapté à un usage par sessions.
// Le moteur de session gère la répétition à court terme (dans la session) ;
// FSRS gère les intervalles entre les jours.
import { createEmptyCard, fsrs, generatorParameters, Rating, State, type Card, type Grade } from 'ts-fsrs'

export { Rating, State }
export type { Card, Grade }

const scheduler = fsrs(
  generatorParameters({
    request_retention: 0.9,
    maximum_interval: 365,
    enable_fuzz: true,
    // Les étapes courtes sont gérées par la session elle-même.
    enable_short_term: false,
  }),
)

/** Progression enregistrée pour un mot (table `cards`). */
export interface CardRecord {
  id: string
  fsrs: Card
  /** Première présentation du mot (fiche découverte). */
  introducedAt: Date
  /** Premier passage validé : le mot compte comme « appris ». */
  learnedAt?: Date
  correct: number
  wrong: number
  /** Résultat de la dernière tentative. */
  lastCorrect?: boolean
  lastSeen?: Date
  /** « Trop facile » : le mot n'est plus proposé (ni révision, ni apprentissage). Réversible. */
  easy?: boolean
}

export function newCardRecord(id: string, now: Date): CardRecord {
  return { id, fsrs: createEmptyCard(now), introducedAt: now, correct: 0, wrong: 0 }
}

export interface Outcome {
  /** Résultat de la première tentative de la session. */
  firstCorrect: boolean
  /** Nombre d'erreurs pendant la session. */
  errors: number
  /** Temps de réponse de la première tentative (ms). */
  ms: number
  /** Le mot a dû être produit (écrit, dit, construit) et pas seulement reconnu. */
  recall?: boolean
}

/** Traduit le comportement pendant la session en note FSRS. */
export function gradeFromOutcome(isNew: boolean, o: Outcome): Grade {
  if (isNew) {
    if (o.errors === 0) return Rating.Good
    if (o.errors === 1) return Rating.Hard
    return Rating.Again
  }
  if (!o.firstCorrect) return Rating.Again
  if (o.errors > 0 || o.ms > 12000) return Rating.Hard
  // « Facile » seulement si le mot a été produit : un QCM rapide ne prouve pas qu'on sait le dire.
  if (o.ms < 2500 && o.recall) return Rating.Easy
  return Rating.Good
}

/** Début du lendemain (heure locale) + 4 h, pour la première révision. */
export function tomorrowMorning(now: Date): Date {
  const d = new Date(now)
  d.setHours(0, 0, 0, 0)
  d.setDate(d.getDate() + 1)
  d.setHours(4)
  return d
}

/**
 * Applique une note FSRS. Pour un mot tout juste appris, la première
 * révision est fixée au lendemain, comme demandé dans le cahier des charges.
 */
export function applyGrade(rec: CardRecord, grade: Grade, now: Date): CardRecord {
  const wasNew = rec.fsrs.state === State.New
  const { card } = scheduler.next(rec.fsrs, now, grade)
  let next = card
  if (wasNew) {
    const due = tomorrowMorning(now)
    next = { ...card, due, scheduled_days: 1 }
  }
  return { ...rec, fsrs: next, learnedAt: rec.learnedAt ?? now }
}

export function retrievability(rec: CardRecord, now: Date): number {
  if (rec.fsrs.state === State.New) return 0
  return scheduler.get_retrievability(rec.fsrs, now, false)
}

export function isDue(rec: CardRecord, now: Date): boolean {
  return !!rec.learnedAt && new Date(rec.fsrs.due).getTime() <= now.getTime()
}

export type Mastery = 'nouveau' | 'court' | 'long' | 'maitrise'

/** Quatre niveaux simples, calculés à partir de la stabilité FSRS (en jours). */
export function mastery(rec: CardRecord | undefined): Mastery {
  if (!rec || !rec.learnedAt) return 'nouveau'
  const s = rec.fsrs.stability
  if (s >= 21) return 'maitrise'
  if (s >= 5) return 'long'
  return 'court'
}

export const MASTERY_LABEL: Record<Mastery, string> = {
  nouveau: 'Nouveau',
  court: 'Court terme',
  long: 'Long terme',
  maitrise: 'Maîtrisé',
}

/**
 * Priorité de révision : les mots qui posent problème d'abord
 * (oublis, erreurs récentes, faible probabilité de rappel).
 */
export function reviewPriority(rec: CardRecord, now: Date): number {
  const r = retrievability(rec, now)
  const errRatio = rec.wrong / Math.max(1, rec.correct + rec.wrong)
  return (1 - r) * 5 + rec.fsrs.lapses * 1.5 + errRatio * 3 + (rec.lastCorrect === false ? 3 : 0)
}
