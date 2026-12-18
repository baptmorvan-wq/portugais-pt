import { describe, expect, it } from 'vitest'
import { createLesson, LESSON_MAX_OLD, LESSON_NEW } from '../../src/core/session'
import { DEFAULT_EX_SECONDS, lessonCosts, lessonTarget, LESSON_TARGETS, measureSeconds, type LessonBudget } from '../../src/core/lessonTime'
import { pickPractice } from '../../src/core/practice'
import { mulberry32 } from '../../src/core/rng'

const ids = (p: string, n: number) => Array.from({ length: n }, (_, i) => `${p}${i}`)
const costs = lessonCosts()
const budget = (seconds: number, fixed = 0): LessonBudget => ({ seconds, costs, fixed })
/** Temps estimé d'une leçon, avec le même modèle que celui qui la construit. */
const estimate = (s: ReturnType<typeof createLesson>, fixed = 0) =>
  fixed + s.items.length * costs.review + s.pending.length * costs.newWord + (s.items.length ? costs.phraseExtra : 0)

describe('leçon calibrée en temps', () => {
  it('durées visées : de 3 min 30 à 6 min 30, 5 min en moyenne', () => {
    expect(LESSON_TARGETS.reduce((a, b) => a + b, 0) / LESSON_TARGETS.length).toBe(300)
    expect(Math.min(...LESSON_TARGETS)).toBe(210)
    expect(Math.max(...LESSON_TARGETS)).toBe(390)
    const seen = new Set(Array.from({ length: 200 }, (_, i) => lessonTarget(mulberry32(i + 1))))
    expect(seen.size).toBe(LESSON_TARGETS.length)
  })

  it('la durée de chaque exercice est mesurée sur les réponses qui se suivent (pauses ignorées)', () => {
    const t0 = Date.parse('2026-12-18T10:00:00')
    const logs = [{ at: t0, exercise: 'pt2fr' }]
    let t = t0
    for (let k = 0; k < 6; k++) {
      t += 20_000
      logs.push({ at: t, exercise: 'say' })
      t += 6_000
      logs.push({ at: t, exercise: 'pt2fr' })
    }
    t += 600_000 // pause de 10 min : ignorée
    logs.push({ at: t, exercise: 'type' })
    const sec = measureSeconds(logs)
    expect(sec.say).toBe(20)
    expect(sec.pt2fr).toBe(6)
    // Trop peu de mesures : la valeur par défaut reste.
    expect(sec.type).toBe(DEFAULT_EX_SECONDS.type)
    expect(sec.phrase).toBe(DEFAULT_EX_SECONDS.phrase)
  })

  it('rien à réviser ni à apprendre : la leçon se remplit de mots déjà appris jusqu’à la durée visée (plus de leçon à 4 questions)', () => {
    const s = createLesson({ due: [], practice: ids('p', 30), resume: [], fresh: [] }, 1, new Set(), 0, budget(300))
    expect(s.items.length).toBeGreaterThan(10)
    expect(Math.abs(estimate(s) - 300)).toBeLessThanOrEqual(costs.review)
  })

  it('une leçon courte et une leçon longue n’ont pas la même taille', () => {
    const parts = { due: ids('d', 40), practice: ids('p', 30), resume: [], fresh: ids('n', 5) }
    const short = createLesson(parts, 1, new Set(), Infinity, budget(210))
    const long = createLesson(parts, 1, new Set(), Infinity, budget(390))
    expect(long.items.length).toBeGreaterThan(short.items.length + 5)
    expect(short.pending).toHaveLength(LESSON_NEW)
    // Beaucoup de révisions : elles passent avant l'entraînement.
    expect(long.items.every((i) => !i.practice)).toBe(true)
  })

  it('les blocs hors mots (volet du jour, verbes, manche de conjugaison) prennent sur le temps des mots', () => {
    const parts = { due: ids('d', 40), practice: [], resume: [], fresh: ids('n', 5) }
    const free = createLesson(parts, 1, new Set(), Infinity, budget(300))
    const busy = createLesson(parts, 1, new Set(), Infinity, budget(300, 120))
    expect(busy.items.length).toBeLessThan(free.items.length)
    expect(Math.abs(estimate(busy, 120) - 300)).toBeLessThanOrEqual(costs.review)
  })

  it('peu de temps et des révisions en attente : un nouveau mot de moins', () => {
    const s = createLesson({ due: ids('d', 10), practice: [], resume: [], fresh: ids('n', 5) }, 1, new Set(), Infinity, budget(210, 110))
    expect(s.pending).toHaveLength(1)
    expect(s.items.length).toBeGreaterThanOrEqual(1)
  })

  it('au moins une révision, les mots de la veille d’abord ; jamais plus de LESSON_MAX_OLD mots', () => {
    const tight = createLesson({ due: ['d0', 'w0'], practice: [], resume: [], fresh: [], wake: ['w0'] }, 1, new Set(), 0, budget(60, 200))
    expect(tight.items.map((i) => i.id)).toEqual(['w0'])
    const fast = { ...costs, review: 1 }
    const huge = createLesson({ due: ids('d', 100), practice: [], resume: [], fresh: [] }, 1, new Set(), 0, { seconds: 300, costs: fast, fixed: 0 })
    expect(huge.items).toHaveLength(LESSON_MAX_OLD)
  })

  it('remplir une leçon ne fait pas revenir les mots qui attendent un long écart', () => {
    const c = (id: string, waits: boolean) => ({
      id,
      hard: false,
      errRatio: 0,
      retrievability: 0.9,
      memory: waits ? { level: 'long' as const, recalls: 3, longestGap: 8 } : undefined,
    })
    const free = ids('f', 12).map((id) => c(id, false))
    const waiting = ids('w', 10).map((id) => c(id, true))
    // 12 mots libres : rien d'autre pour une grande leçon.
    expect(pickPractice([...free, ...waiting] as never, 30, mulberry32(1), 10).every((id) => id.startsWith('f'))).toBe(true)
    // Très peu de mots : on complète jusqu'à 10, comme avant.
    expect(pickPractice([...free.slice(0, 4), ...waiting] as never, 30, mulberry32(1), 10)).toHaveLength(10)
  })
})
