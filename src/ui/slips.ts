// Enregistre une réponse dite au micro dans les cartes de verbes : la carte travaillée, puis
// les autres verbes mal conjugués (voir core/verbSlips.ts pour les règles).
import { getCards, recordVerbCard } from '../data/repo'
import { knownVerbs } from '../core/lessonVerbs'
import { slipCards, type VerbSlip } from '../core/verbSlips'
import { verbData } from '../core/verbs'
import { Rating, type Grade } from '../core/srs'
import { isFast, type DrillItem } from '../core/verbDrill'
import type { Item } from '../core/types'
import { verbOf } from './Verbs'

export interface CardResult {
  grade: Grade
  ok: boolean
}

/** Verbes mal conjugués : chacun compte comme une erreur sur ce verbe et ce temps. Renvoie les cartes touchées. */
export async function recordSlips(slips: VerbSlip[] | undefined, items: Item[], skip: string[] = [], now = new Date()): Promise<string[]> {
  if (!slips?.length) return []
  const data = verbData()
  const cards = await getCards()
  const known = new Set(knownVerbs(items, cards, data, verbOf))
  const todo = slipCards(slips, data, cards, known, skip)
  // Pas de journal ici : la série du jour et les stats comptent déjà la réponse elle-même.
  for (const { id } of todo) await recordVerbCard(id, Rating.Again, false, now)
  return todo.map((t) => t.id)
}

/**
 * Réponse à une question de verbe : la carte de la question (sauf si la faute n'avait rien à voir
 * avec les verbes et que la forme n'a pas été dite : `card` = null), puis les autres verbes mal conjugués.
 */
export async function recordVerbAnswer(
  item: DrillItem,
  a: { grade: Grade; ok: boolean; ms: number; given?: string; card?: CardResult | null; slips?: VerbSlip[]; mode?: string },
  items: Item[],
  mode: string,
): Promise<void> {
  const now = new Date()
  const c = a.card === undefined ? { grade: a.grade, ok: a.ok } : a.card
  if (c) await recordVerbCard(item.cardId, c.grade, c.ok, now, { mode, tense: item.tense, given: a.given, ms: a.ms, fast: isFast(a.mode ?? mode, a.ms) })
  await recordSlips(a.slips, items, [item.cardId], now)
}
