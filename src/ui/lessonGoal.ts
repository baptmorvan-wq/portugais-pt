// Objectif de la prochaine leçon (19/12), calculé de la même façon pour l'accueil et pour la leçon.
import type { Catalog } from '../data/catalog'
import { getCards, lessonParts } from '../data/repo'
import { verbData, type VerbData } from '../core/verbs'
import { knownVerbs } from '../core/lessonVerbs'
import { goalTurn, nextVerbPair, pairCells, pickGoal, type LessonGoal, type VerbPair } from '../core/verbGoal'
import { allUnits, seenUnits, unitOfCard } from '../core/units'
import { verbOf } from './Verbs'

export async function previewGoal(catalog: Catalog): Promise<LessonGoal> {
  const [{ maxNew }, cards] = await Promise.all([lessonParts(catalog), getCards()])
  const data = verbData()
  const known = knownVerbs(catalog.items, cards, data, verbOf)
  return pickGoal(goalTurn(), nextVerbPair(data, known, cards), maxNew)
}

/** Règle à montrer avant d'apprendre ce verbe : celle de sa famille (ou des réguliers), si jamais vue. */
export function ruleFor(data: VerbData, pair: VerbPair): string | undefined {
  const seen = seenUnits()
  const ids = new Set(pairCells(data, pair).map((id) => unitOfCard(id, data)?.id).filter((x): x is string => !!x))
  const fresh = allUnits(data).filter((u) => ids.has(u.id) && !seen.has(u.id) && !u.later)
  // La famille du verbe (fiz, disse…) passe avant la règle des réguliers.
  return (fresh.find((u) => u.verbs.includes(pair.inf)) ?? fresh[0])?.id
}
