// Objectif du jour : une journée qui se termine (inspiré de Lingvist, rapport
// « Stratégies des meilleures apps de langues », 07/12/2026).
// Trois jauges : les révisions du jour, les nouveaux mots (avec un plafond) et le taux de réussite.
// Le plafond évite l'emballement des révisions (première cause d'abandon chez les utilisateurs
// d'Anki, rapport « Fala face à Anki ») : 10 nouveaux mots par jour, moins si la veille a été
// difficile, et aucun tant que trop de révisions attendent.

/** Nouveaux mots par jour par défaut (réglable dans Réglages). */
export const DAILY_NEW = 10
/** Plafond réduit (pour 10 par jour) le lendemain d'une journée à moins de 80 % de réussite. */
export const DAILY_NEW_LOW = 6
/** Au-delà de ce nombre de révisions en attente, plus de nouveaux mots tant qu'elles ne sont pas faites. */
export const BACKLOG = 30
/** Taux de réussite visé. */
export const SUCCESS_GOAL = 0.8
/** Réponses minimum pour juger une journée (sinon le taux ne veut rien dire). */
export const SUCCESS_MIN_ANSWERS = 10

export interface DayCounts {
  /** Mots appris ce jour-là (déjà connus compris). */
  learned: number
  /** Parmi eux, mots déjà connus (confirmés par un rappel) : ils ne comptent pas dans le plafond. */
  known?: number
  reviewed: number
  correct: number
  wrong: number
}

export interface DailyGoal {
  reviewsDone: number
  reviewsTotal: number
  newDone: number
  newCap: number
  /** Nouveaux mots encore possibles aujourd'hui. */
  newLeft: number
  /** Taux de réussite du jour (null : pas encore de réponse). */
  success: number | null
  /** Trop de révisions en attente, ou mots récents à consolider : les nouveaux mots attendent. */
  paused: boolean
  /** Les nouveaux mots attendent que les mots récents soient consolidés (core/consolidate.ts). */
  consolidating?: boolean
  /** Plafond réduit à cause d'une veille difficile. */
  reduced: boolean
  /** Journée finie : révisions faites et plus de nouveaux mots à prendre. */
  done: boolean
}

const rate = (d?: DayCounts) => (d && d.correct + d.wrong > 0 ? d.correct / (d.correct + d.wrong) : null)

/**
 * `due` : révisions encore à faire aujourd'hui ; `remaining` : mots du catalogue jamais vus ;
 * `consolidating` : des mots récents doivent être consolidés avant d'en apprendre d'autres.
 */
export function dailyGoal(
  today: DayCounts | undefined,
  yesterday: DayCounts | undefined,
  due: number,
  remaining: number,
  newPerDay = DAILY_NEW,
  consolidating = false,
): DailyGoal {
  const t = today ?? { learned: 0, reviewed: 0, correct: 0, wrong: 0 }
  const y = rate(yesterday)
  const reduced = y !== null && y < SUCCESS_GOAL && yesterday!.correct + yesterday!.wrong >= SUCCESS_MIN_ANSWERS
  // Plafond choisi dans Réglages (10 par défaut) ; réduit d'environ 40 % après une veille difficile.
  const newCap = reduced ? Math.min(newPerDay, Math.max(3, Math.round((newPerDay * DAILY_NEW_LOW) / DAILY_NEW))) : newPerDay
  const newDone = Math.max(0, t.learned - (t.known ?? 0))
  const left = Math.max(0, Math.min(newCap - newDone, remaining))
  // Pause de consolidation seulement s'il restait des nouveaux mots à prendre aujourd'hui.
  const hold = consolidating && left > 0
  const paused = due > BACKLOG || hold
  const newLeft = paused ? 0 : left
  return {
    reviewsDone: t.reviewed,
    reviewsTotal: t.reviewed + due,
    newDone,
    newCap,
    newLeft,
    success: rate(t),
    paused,
    reduced,
    ...(hold ? { consolidating: true } : {}),
    done: due === 0 && newLeft === 0 && !hold,
  }
}
