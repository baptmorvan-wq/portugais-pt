// Objectif de la prochaine leçon (19/12), calculé de la même façon pour l'accueil et pour la leçon.
import type { Catalog } from '../data/catalog'
import { dayKey, getCards, lessonParts } from '../data/repo'
import { verbData, type VerbData } from '../core/verbs'
import { knownVerbs } from '../core/lessonVerbs'
import { EAR_IN_LESSON, earQuestions, type EarQ } from '../core/ear'
import { listenBlock, type ListenBlock } from '../core/strand'
import { knownFn, loadStories, todayStory } from '../data/stories'
import type { CardRecord } from '../core/srs'
import type { Rng } from '../core/rng'
import {
  LISTEN_DAY_KEY,
  goalChoices,
  goalPick,
  goalTurn,
  nextVerbPair,
  pairCells,
  pickGoal,
  type GoalOptions,
  type LessonGoal,
  type VerbPair,
} from '../core/verbGoal'
import { allUnits, seenUnits, unitOfCard } from '../core/units'
import { verbOf } from './Verbs'

/** Leçon Écoute déjà faite aujourd'hui ? */
export function listenDoneToday(now = new Date()): boolean {
  return localStorage.getItem(LISTEN_DAY_KEY) === dayKey(now)
}
export function markListenDone(now = new Date()): void {
  localStorage.setItem(LISTEN_DAY_KEY, dayKey(now))
}

/** Contenu à écouter : une histoire bien couverte (phrases entendues) et les questions d'oreille. */
export async function listenContent(catalog: Catalog, cards: Map<string, CardRecord>, rng: Rng): Promise<{ listen: ListenBlock | null; ear: EarQ[] }> {
  const ear = earQuestions(catalog.items, cards, EAR_IN_LESSON, rng)
  let listen: ListenBlock | null = null
  try {
    const stories = await loadStories()
    const isKnown = knownFn(cards, catalog)
    const today = await todayStory(stories, isKnown).catch(() => null)
    listen = listenBlock(stories, isKnown, rng, today?.id)
  } catch {
    // Hors ligne sans histoires en cache : pas d'écoute d'histoire.
  }
  return { listen, ear }
}

/** Ce qui décide de l'objectif : verbe à apprendre, mots permis, révisions dues, écoute possible. */
export async function goalOptions(catalog: Catalog, rng: Rng = Math.random): Promise<GoalOptions> {
  const [{ maxNew, parts }, cards] = await Promise.all([lessonParts(catalog), getCards()])
  const data = verbData()
  const known = knownVerbs(catalog.items, cards, data, verbOf)
  let listen = false
  if (!listenDoneToday()) {
    const c = await listenContent(catalog, cards, rng)
    listen = !!c.listen || c.ear.length > 0
  }
  return { verb: nextVerbPair(data, known, cards), newWords: maxNew, due: parts.due.length, listen }
}

export async function previewGoal(catalog: Catalog): Promise<{ goal: LessonGoal; choices: LessonGoal[] }> {
  const o = await goalOptions(catalog)
  return { goal: pickGoal(goalTurn(), o, goalPick()), choices: goalChoices(o) }
}

/** Règle à montrer avant d'apprendre ce verbe : celle de sa famille (ou des réguliers), si jamais vue. */
export function ruleFor(data: VerbData, pair: VerbPair): string | undefined {
  const seen = seenUnits()
  const ids = new Set(pairCells(data, pair).map((id) => unitOfCard(id, data)?.id).filter((x): x is string => !!x))
  const fresh = allUnits(data).filter((u) => ids.has(u.id) && !seen.has(u.id) && !u.later)
  // La famille du verbe (fiz, disse…) passe avant la règle des réguliers.
  return (fresh.find((u) => u.verbs.includes(pair.inf)) ?? fresh[0])?.id
}
