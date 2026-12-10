// Consolider avant d'apprendre : tant que les mots appris ces derniers jours ne tiennent pas,
// la leçon les fait retravailler au lieu d'en ajouter de nouveaux (demande de Baptiste, 10/12 :
// « je n'ai pas le temps de travailler les mots de la veille que j'en ai déjà plein de nouveaux »).
// C'est l'app qui décide, mot par mot, d'après les réponses :
// - un mot récent pas encore revu depuis la nuit « attend » : tant qu'il en reste, pas de nouveau mot ;
// - un mot récent raté aujourd'hui est « fragile » jusqu'à ce qu'il soit réussi plus tard, dans une
//   autre leçon (pas juste après l'erreur, quand la réponse vient d'être montrée) ;
// - 3 mots fragiles ou plus : pas de nouveau mot ; 1 ou 2 : 2 nouveaux mots au plus.
// Un mot récent est « consolidé » dès qu'il a été retrouvé de mémoire après une nuit (core/memory.ts).

import { isHot, memoryDay, type LoggedAttempt, type MemoryState } from './memory'

/** Un mot appris depuis moins de ce nombre de jours (et jamais retrouvé après une nuit) est récent. */
export const RECENT_DAYS = 3
/** À partir de ce nombre de mots fragiles, la leçon ne propose plus de nouveau mot. */
export const SHAKY_STOP = 3
/** Nouveaux mots au plus par leçon quand quelques mots sont encore fragiles. */
export const SHAKY_NEW = 2
/** Une réussite compte comme « retravaillé » si le mot n'avait pas été vu depuis ce délai (une autre leçon). */
export const RETRY_GAP_MS = 5 * 60_000

export interface RecentCard {
  id: string
  learnedAt?: Date
  lastSeen?: Date
  known?: boolean
  easy?: boolean
}

export interface Consolidation {
  /** Mots récents pas encore revus depuis la nuit : à revoir avant tout nouveau mot. */
  waiting: string[]
  /** Mots récents ratés aujourd'hui et pas encore réussis dans une autre leçon. */
  shaky: string[]
}

/** Le mot a été raté aujourd'hui, et pas encore réussi après une pause (dans une leçon suivante). */
export function shakyToday(attempts: LoggedAttempt[], now: Date, learnedAt?: Date): boolean {
  const today = memoryDay(now)
  // Les erreurs pendant l'apprentissage même du mot (avant sa validation) sont normales : elles ne comptent pas.
  const from = learnedAt ? new Date(learnedAt).getTime() : 0
  const list = attempts
    .filter((a) => memoryDay(new Date(a.at)) === today && new Date(a.at).getTime() > from)
    .sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime())
  let lastWrong = -1
  list.forEach((a, i) => {
    if (!a.correct) lastWrong = i
  })
  if (lastWrong < 0) return false
  for (let i = lastWrong + 1; i < list.length; i++) {
    const gap = new Date(list[i].at).getTime() - new Date(list[i - 1].at).getTime()
    if (list[i].correct && gap >= RETRY_GAP_MS) return false
  }
  return true
}

export function consolidation(
  cards: Iterable<RecentCard>,
  memory: Map<string, MemoryState>,
  attempts: Map<string, LoggedAttempt[]>,
  now: Date,
  inCatalog: (id: string) => boolean = () => true,
): Consolidation {
  const list = [...cards]
  const today = memoryDay(now)
  const waiting: string[] = []
  const shaky: string[] = []
  for (const c of list) {
    if (!c.learnedAt || c.known || c.easy || !inCatalog(c.id)) continue
    if (today - memoryDay(new Date(c.learnedAt)) > RECENT_DAYS) continue
    // Déjà retrouvé de mémoire après une nuit (et pas oublié depuis) : il tient.
    if ((memory.get(c.id)?.recalls ?? 0) > 0) continue
    const seen = new Date(c.lastSeen ?? c.learnedAt)
    if (!isHot(seen, now)) waiting.push(c.id)
    else if (shakyToday(attempts.get(c.id) ?? [], now, c.learnedAt)) shaky.push(c.id)
  }
  // Les plus anciens d'abord : ce sont eux qui risquent le plus d'être oubliés.
  const learned = new Map(list.map((c) => [c.id, new Date(c.learnedAt ?? 0).getTime()]))
  waiting.sort((a, b) => learned.get(a)! - learned.get(b)!)
  return { waiting, shaky }
}

/** Nouveaux mots permis dans la prochaine leçon, compte tenu de ce qui reste à consolider. */
export function newWordsAfterConsolidation(c: Consolidation, newLeft: number): number {
  if (c.waiting.length > 0 || c.shaky.length >= SHAKY_STOP) return 0
  if (c.shaky.length > 0) return Math.min(newLeft, SHAKY_NEW)
  return newLeft
}
