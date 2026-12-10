// Quand un mot est-il vraiment retenu ? Les niveaux « Long terme » et « Maîtrisé »
// ne reposent plus seulement sur la prédiction de FSRS, mais sur des preuves :
// des rappels réussis, sur des jours différents, après des écarts de plus en plus longs.
// Justification : rapport « Quand un mot est vraiment connu » (recherche du projet).
//
// - La consolidation d'un mot nouveau se fait surtout pendant le sommeil des nuits
//   suivantes : réussir plusieurs fois le soir même ne prouve rien.
// - Une réussite ne compte que si c'est la première réponse de la journée pour ce mot
//   (« rappel à froid »), et seulement à partir du lendemain de l'apprentissage.
// - Une erreur au premier essai d'une journée remet la série à zéro.
// - Leçons d'entraînement libre : le mot est vu, mais une réussite n'y compte pas comme rappel.
// - Fala regarde l'heure : un « jour » commence à 4 h du matin (une nuit est passée), et une
//   réponse donnée moins de 6 h après le passage précédent est une révision « à chaud »
//   (l'hippocampe garde encore la trace) : elle ne compte pas comme rappel.
// Tout est recalculé depuis le journal des réponses : rien à migrer.

import type { Mastery } from './srs'

/** Long terme : 3 rappels réussis d'affilée, dont un après au moins 7 jours sans voir le mot. */
export const LONG_RECALLS = 3
export const LONG_GAP = 7
/** Maîtrisé : 4 rappels réussis d'affilée, dont un après au moins 21 jours, et au moins une fois produit. */
export const MASTER_RECALLS = 4
export const MASTER_GAP = 21
/**
 * Tant qu'un mot n'est pas « long terme », l'écart avant le prochain rappel est plafonné
 * (réapprentissage successif) : 1 jour après un oubli ou le jour d'apprentissage,
 * 3 jours après le 1er rappel réussi, 7 jours ensuite.
 */
export const CONSOLIDATION_CAPS = [1, 3, 7]
/**
 * Mot transparent (difícil / difficile, core/transparent.ts) : 2e rappel dès le lendemain du 1er,
 * puis directement l'écart de 7 jours. Long terme possible en 9 jours au lieu de 11 (demande de Baptiste, 10/12).
 */
export const FAST_CAPS = [1, 1, 7]

/** Exercices où le mot doit être retrouvé et produit, pas seulement reconnu. */
export const PRODUCTION_EXERCISES = new Set(['fr2pt', 'type', 'order', 'say', 'image'])

export interface LoggedAttempt {
  at: Date
  correct: boolean
  exercise?: string
  /** Réponse donnée pendant une leçon d'entraînement libre (voir core/practice.ts). */
  practice?: boolean
}

export interface MemoryState {
  level: Mastery
  /** Rappels à froid réussis d'affilée, sur des jours différents. */
  recalls: number
  /** Plus long écart (en jours) réussi dans cette série. */
  longestGap: number
  /** Le mot a été produit correctement (écrit, dit…) pendant cette série. */
  produced: boolean
  /** Dernier jour où le mot a été travaillé (minuit, heure locale). */
  lastDay?: Date
  /** Mot transparent : consolidation plus rapide (FAST_CAPS). */
  fast?: boolean
}

/** Numéro du jour local (pour compter des écarts en jours calendaires). */
export function dayNumber(d: Date): number {
  return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000)
}

/** Heure à laquelle commence un jour de Fala : avant, c'est encore la nuit d'avant. */
export const DAY_START_HOUR = 4
/** En dessous de cet écart, revoir un mot est une révision « à chaud » : elle ne prouve pas la mémoire à long terme. */
export const HOT_HOURS = 6

/** Jour de mémoire : comme `dayNumber`, mais le jour commence à 4 h (0 h 30 compte encore pour la veille). */
export function memoryDay(d: Date): number {
  return dayNumber(new Date(new Date(d).getTime() - DAY_START_HOUR * 3600000))
}

/**
 * Le mot a été vu « à chaud » : il y a moins de 6 h, ou sans qu'une nuit soit passée depuis.
 * Le revoir maintenant fait travailler la trace rapide (hippocampe), pas la mémoire à long terme.
 */
export function isHot(seen: Date | undefined, now: Date): boolean {
  if (!seen) return false
  const t = new Date(seen)
  return now.getTime() - t.getTime() < HOT_HOURS * 3600000 || memoryDay(t) === memoryDay(now)
}

const NEW: MemoryState = { level: 'nouveau', recalls: 0, longestGap: 0, produced: false }

/**
 * Rejoue l'historique d'un mot pour savoir où il en est.
 * `hard` : le mot est dans les mots difficiles, il ne peut pas être « long terme ».
 */
export function memoryState(learnedAt: Date | undefined, attempts: LoggedAttempt[], hard = false): MemoryState {
  if (!learnedAt) return NEW
  const learnDay = memoryDay(new Date(learnedAt))
  const sorted = [...attempts].sort((x, y) => new Date(x.at).getTime() - new Date(y.at).getTime())
  // Passage précédent de chaque réponse (ou l'apprentissage), pour repérer les révisions à chaud.
  const before = new Map<LoggedAttempt, number>()
  let lastAt = new Date(learnedAt).getTime()
  for (const a of sorted) {
    before.set(a, lastAt)
    lastAt = Math.max(lastAt, new Date(a.at).getTime())
  }
  const byDay = new Map<number, LoggedAttempt[]>()
  for (const a of sorted) {
    const k = memoryDay(new Date(a.at))
    const list = byDay.get(k)
    if (list) list.push(a)
    else byDay.set(k, [a])
  }
  const days = [...byDay.keys()].sort((a, b) => a - b)
  let prev = learnDay
  let recalls = 0
  let longestGap = 0
  let produced = false
  let lastDay = learnDay
  for (const k of days) {
    if (k <= learnDay) continue
    const list = byDay.get(k)!
    // Leçon d'entraînement libre en premier ce jour-là : le mot est « vu » (l'écart repart
    // de ce jour), une erreur montre qu'il est oublié, mais une réussite ne compte pas
    // comme rappel prouvé : seules les révisions prévues font monter de niveau. Elle ne
    // repousse pas non plus la prochaine révision prévue (lastDay inchangé).
    // Même chose pour une réussite à chaud (moins de 6 h après le passage précédent, par
    // exemple appris à 23 h et revu à 4 h 30) : la trace est encore toute fraîche.
    const hot = new Date(list[0].at).getTime() - before.get(list[0])! < HOT_HOURS * 3600000
    if ((list[0].practice || hot) && list[0].correct) {
      prev = k
      continue
    }
    lastDay = Math.max(lastDay, k)
    if (list[0].correct) {
      recalls++
      longestGap = Math.max(longestGap, k - prev)
      if (list.some((a) => a.correct && PRODUCTION_EXERCISES.has(a.exercise ?? ''))) produced = true
    } else {
      recalls = 0
      longestGap = 0
      produced = false
    }
    prev = k
  }
  let level: Mastery = 'court'
  if (!hard && recalls >= LONG_RECALLS && longestGap >= LONG_GAP) level = 'long'
  if (!hard && recalls >= MASTER_RECALLS && longestGap >= MASTER_GAP && produced) level = 'maitrise'
  const last = new Date(lastDay * 86400000)
  return { level, recalls, longestGap, produced, lastDay: new Date(last.getUTCFullYear(), last.getUTCMonth(), last.getUTCDate()) }
}

/**
 * Date limite du prochain rappel tant que le mot est en consolidation (niveau « court terme »),
 * à 4 h du matin. Au-delà, c'est FSRS seul qui décide.
 */
export function consolidationDue(m: MemoryState): Date | undefined {
  if (m.level !== 'court' || !m.lastDay) return undefined
  const caps = m.fast ? FAST_CAPS : CONSOLIDATION_CAPS
  const cap = caps[Math.min(m.recalls, caps.length - 1)]
  const d = new Date(m.lastDay)
  d.setDate(d.getDate() + cap)
  d.setHours(4, 0, 0, 0)
  return d
}

/** Prochaine révision effective : la plus proche entre FSRS et le plafond de consolidation. */
export function effectiveDue(fsrsDue: Date, m: MemoryState | undefined): Date {
  const cap = m && consolidationDue(m)
  const due = new Date(fsrsDue)
  return cap && cap.getTime() < due.getTime() ? cap : due
}

export const LONG_RULE = `Un mot passe « Long terme » quand tu l’as retrouvé du premier coup ${LONG_RECALLS} jours différents d’affilée (sans compter le jour où tu l’as appris), dont une fois après au moins ${LONG_GAP} jours sans le voir.`
export const MASTER_RULE = `Il devient « Maîtrisé » après ${MASTER_RECALLS} réussites d’affilée, dont une après au moins ${MASTER_GAP} jours, et au moins une fois en le retrouvant toi-même (écrit ou dit).`

/** Ce qu'il manque pour passer au niveau suivant, en une phrase courte. */
export function nextStepHint(m: MemoryState): string {
  const gap = (n: number) => (n <= 1 ? `${n} jour` : `${n} jours`)
  if (m.level === 'nouveau') return 'Pas encore appris.'
  if (m.level === 'court') {
    const parts = [`${Math.min(m.recalls, LONG_RECALLS)}/${LONG_RECALLS} rappels réussis d’affilée`]
    if (m.longestGap < LONG_GAP) parts.push(`plus long écart ${gap(m.longestGap)} sur ${LONG_GAP}`)
    return `Vers le long terme : ${parts.join(' · ')}`
  }
  if (m.level === 'long') {
    const parts = [`${Math.min(m.recalls, MASTER_RECALLS)}/${MASTER_RECALLS} rappels`]
    if (m.longestGap < MASTER_GAP) parts.push(`plus long écart ${gap(m.longestGap)} sur ${MASTER_GAP}`)
    if (!m.produced) parts.push('à retrouver toi-même une fois')
    return `Vers « Maîtrisé » : ${parts.join(' · ')}`
  }
  return `Maîtrisé : ${m.recalls} rappels réussis d’affilée, jusqu’à ${gap(m.longestGap)} d’écart.`
}
