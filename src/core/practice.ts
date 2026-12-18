// Leçons d'entraînement libre : autant qu'on veut, chaque jour, sur des mots déjà appris.
//
// Elles ne doivent pas casser la répétition espacée :
// - le planning FSRS n'est pas modifié (comme l'« étude personnalisée » d'Anki) ;
// - une réussite en entraînement ne compte pas comme « rappel » pour les niveaux
//   Long terme / Maîtrisé (voir core/memory.ts) ; le mot est seulement « vu » ;
// - on évite les mots qui attendent un long écart pour prouver qu'ils sont retenus
//   (les revoir maintenant ferait repartir cet écart de zéro), sauf s'il n'y a rien d'autre.
// Les mots déjà à réviser aujourd'hui passent par les révisions, pas par ici.

import { LONG_GAP, LONG_RECALLS, MASTER_GAP, type MemoryState } from './memory'
import type { Rng } from './rng'

export const LESSON_SIZE = 10

export interface PracticeCandidate {
  id: string
  /** Mot difficile (beaucoup d'erreurs récentes). */
  hard: boolean
  /** Part d'erreurs dans toutes les réponses (0 à 1). */
  errRatio: number
  lastCorrect?: boolean
  /** Probabilité de s'en souvenir maintenant, selon FSRS (0 à 1). */
  retrievability: number
  /** Jours depuis le dernier passage (révision ou leçon) ; 0 = aujourd'hui. */
  daysSinceSeen?: number
  memory?: MemoryState
}

/**
 * Le mot attend un long écart pour monter de niveau : un rappel réussi après
 * au moins 7 jours (vers Long terme) ou 21 jours (vers Maîtrisé).
 */
export function waitsForGap(m: MemoryState | undefined): boolean {
  if (!m) return false
  if (m.level === 'court') return m.recalls >= LONG_RECALLS - 1 && m.longestGap < LONG_GAP
  if (m.level === 'long') return m.longestGap < MASTER_GAP
  return false
}

/** Un mot vu récemment passe derrière les autres pendant quelques jours, pour faire tourner les leçons. */
const RECENT_PENALTY = [8, 5, 2]

function score(c: PracticeCandidate): number {
  const recent = c.daysSinceSeen === undefined ? 0 : (RECENT_PENALTY[c.daysSinceSeen] ?? 0)
  return (c.hard ? 5 : 0) + c.errRatio * 3 + (c.lastCorrect === false ? 3 : 0) + (1 - c.retrievability) * 5 - recent
}

/**
 * Choisit les mots d'une leçon : les plus fragiles d'abord, avec un peu de hasard
 * pour que deux leçons de suite ne se ressemblent pas, et sans reprendre les mots
 * déjà vus aujourd'hui tant qu'il en reste d'autres.
 * `fillTo` : jusqu'où compléter avec des mots qui attendent un long écart (par défaut `n`).
 */
export function pickPractice(candidates: PracticeCandidate[], n: number, rng: Rng, fillTo = n): string[] {
  const ranked = (list: PracticeCandidate[]) =>
    list
      .map((c) => ({ id: c.id, s: score(c) + rng() * 4 }))
      .sort((a, b) => b.s - a.s)
      .map((x) => x.id)
  const free = candidates.filter((c) => !waitsForGap(c.memory))
  const protectedOnes = candidates.filter((c) => waitsForGap(c.memory))
  const out = ranked(free).slice(0, n)
  // Mots qui attendent un long écart : seulement pour compléter une petite leçon (`fillTo`), jamais pour en allonger une.
  if (out.length < fillTo) out.push(...ranked(protectedOnes).slice(0, fillTo - out.length))
  return out
}
