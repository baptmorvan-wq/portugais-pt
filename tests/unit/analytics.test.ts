import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { computeAnalytics, tenseKey, type LogRow } from '../../src/core/analytics'
import { newCardRecord, applyGrade, Rating, type CardRecord } from '../../src/core/srs'
import { useDatabase } from '../../src/data/db'
import { getAnalytics, recordAnswer, recordFinished, recordVerbCard } from '../../src/data/repo'
import { realCatalog } from './helpers'

const day = (d: number, h = 19) => new Date(2026, 11, d, h, 0, 0)
const catalog = realCatalog()
const [w1, w2, w3] = catalog.items.filter((i) => i.kind !== 'forme')
const forme = catalog.items.find((i) => i.tense?.startsWith('passé simple'))!

function learned(id: string, d: number): CardRecord {
  return applyGrade(newCardRecord(id, day(d)), Rating.Good, day(d))
}

describe('statistiques de progression', () => {
  const logs: LogRow[] = [
    // Jour 1 : apprentissage, avec une confusion en « Reconnaître ».
    { itemId: w1.id, at: day(1), exercise: 'pt2fr', correct: false, ms: 4000, given: 'autre chose' },
    { itemId: w1.id, at: day(1, 20), exercise: 'pt2fr', correct: true, ms: 3000 },
    { itemId: w2.id, at: day(1), exercise: 'listen', correct: true, ms: 2000 },
    // Jour 2 : rappels à froid (le premier de la journée compte, pas les suivants).
    { itemId: w1.id, at: day(2, 9), exercise: 'fr2pt', correct: true, ms: 2500 },
    { itemId: w1.id, at: day(2, 10), exercise: 'fr2pt', correct: false, ms: 2500, given: w2.pt },
    { itemId: w2.id, at: day(2, 9), exercise: 'listen', correct: false, ms: 5000, given: w3.pt },
    // Section Verbes et formes conjuguées : même temps « passé ».
    { itemId: 'vb:ser:1:0', at: day(2), exercise: 'verbe-ecrit', correct: false, ms: 0, tense: 'Passé (pretérito perfeito)' },
    { itemId: forme.id, at: day(2), exercise: 'conj', correct: true, ms: 3000 },
  ]
  const cards = new Map([
    [w1.id, learned(w1.id, 1)],
    [w2.id, learned(w2.id, 1)],
    [forme.id, learned(forme.id, 1)],
  ])
  const a = computeAnalytics(logs, cards, catalog.byId, catalog.items.length, new Set([w2.id]), day(3, 12))

  it('compte les mots appris, les niveaux et les mots à découvrir', () => {
    expect(a.learned).toBe(3)
    expect(a.levels.court).toBe(3)
    expect(a.levels.aDecouvrir).toBe(catalog.items.length - 3)
  })

  it('rétention réelle : seulement le premier essai de la journée, après le jour d’apprentissage', () => {
    // w1 jour 2 (juste), w2 jour 2 (faux), forme jour 2 (juste) ; vb: n'est pas un mot du catalogue.
    expect(a.retention.n).toBe(3)
    expect(a.retention.rate).toBeCloseTo(2 / 3)
  })

  it('réussite par exercice, triée du plus faible au plus fort', () => {
    const ex = Object.fromEntries(a.byExercise.map((r) => [r.key, r]))
    expect(ex.pt2fr.n).toBe(2)
    expect(ex.pt2fr.rate).toBe(0.5)
    expect(ex['verbe-ecrit'].label).toBe('Verbes à l’écrit')
    expect(a.byExercise[0].rate).toBeLessThanOrEqual(a.byExercise[a.byExercise.length - 1].rate)
  })

  it('réunit le temps verbal du catalogue et de la section Verbes', () => {
    expect(tenseKey('passé simple (pretérito perfeito)')).toBe('passé')
    expect(tenseKey('Passé (pretérito perfeito)')).toBe('passé')
    const passe = a.byTense.find((r) => r.key === 'passé')!
    expect(passe.n).toBe(2)
    expect(passe.ok).toBe(1)
  })

  it('liste les mots ratés et les confusions', () => {
    expect(a.worstWords[0].id).toBe(w1.id)
    expect(a.worstWords.find((w) => w.id === w2.id)?.hard).toBe(true)
    const c = a.confusions.find((x) => x.id === w1.id && x.given === w2.pt)!
    expect(c.expected).toBe(w1.pt)
    expect(a.confusions.find((x) => x.given === 'autre chose')?.fr).toBe(true)
  })

  it('calendrier, record de série et prévisions', () => {
    expect(a.heatmap.length).toBe(18 * 7)
    expect(a.heatmap.find((d) => d.day === '2026-12-02')?.n).toBe(5)
    expect(a.activeDays).toBe(2)
    expect(a.bestStreak).toBe(2)
    expect(a.forecast.length).toBe(14)
    // Le mot difficile est à revoir aujourd'hui.
    expect(a.forecast[0].n).toBeGreaterThanOrEqual(1)
    expect(a.forecast.reduce((s, d) => s + d.n, 0)).toBe(3)
  })

  it('aucune réponse : pas de plantage', () => {
    const e = computeAnalytics([], new Map(), catalog.byId, catalog.items.length)
    expect(e.totalAnswers).toBe(0)
    expect(e.recallToday).toBe(0)
    expect(e.insights).toEqual([])
  })
})

describe('journal de la section Verbes', () => {
  it('chaque forme travaillée est enregistrée avec son temps et compte pour la série', async () => {
    useDatabase('analytics-' + Math.random())
    await recordVerbCard('vb:ser:1:0', Rating.Again, false, day(5), { mode: 'ecrit', tense: 'Passé (pretérito perfeito)' })
    await recordAnswer(w1.id, 'pt2fr', true, 2000, undefined, day(5))
    await recordFinished({ id: w1.id, errors: 0, done: true, firstCorrect: true, firstMs: 2000, firstType: 'pt2fr' } as never, day(5))
    const a = await getAnalytics(catalog, day(5, 22))
    expect(a.totalAnswers).toBe(2)
    expect(a.byTense.find((r) => r.key === 'passé')?.n).toBe(1)
    expect(a.learned).toBe(1)
  })
})
