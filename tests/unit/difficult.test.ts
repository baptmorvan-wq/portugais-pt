import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { analyse, exitProgress, type Attempt } from '../../src/core/difficult'
import { useDatabase } from '../../src/data/db'
import { dueIds, getCards, getDifficulties, getStats, hardIds, recordAnswer, recordFinished } from '../../src/data/repo'
import { answer, createReviewSession, HARD_REPS } from '../../src/core/session'
import { realCatalog } from './helpers'

const day = (d: number, h = 19) => new Date(2026, 11, d, h, 0, 0)
const att = (d: number, ...res: boolean[]): Attempt[] => res.map((correct, i) => ({ at: new Date(day(d).getTime() + i * 60000), correct }))

describe('repérage des mots difficiles', () => {
  it('un mot devient difficile à 3 erreurs sur les 8 dernières réponses', () => {
    expect(analyse(att(1, true, false, true, false)).hard).toBe(false)
    const d = analyse(att(1, true, false, true, false, false))
    expect(d.hard).toBe(true)
    expect(exitProgress(d)).toBeLessThan(1)
  })

  it('des erreurs anciennes et espacées ne suffisent pas', () => {
    expect(analyse(att(1, false, true, true, true, true, false, true, true, true, true, false)).hard).toBe(false)
  })

  it('il ne sort pas après 3 bonnes réponses le même jour', () => {
    const d = analyse([...att(1, false, false, false), ...att(2, true, true, true, true, true, true, true, true, true, true)])
    // 10 bonnes de suite mais un seul jour depuis qu'il est difficile
    expect(d.hard).toBe(true)
    expect(d.days).toBe(1)
  })

  it('il sort à 80 % sur 10 réponses, 3 justes d’affilée, sur 2 jours', () => {
    const before = analyse([...att(1, false, false, false), ...att(2, true, true, true, true, true), ...att(3, true, true)])
    // 7/10 = 70 % : pas encore
    expect(before.hard).toBe(true)
    const after = analyse([...att(1, false, false, false), ...att(2, true, true, true, true, true), ...att(3, true, true, true, true)])
    expect(after.hard).toBe(false)
    expect(after.clearedAt).toBeDefined()
  })

  it('une erreur remet la série à zéro, et un mot sorti peut redevenir difficile', () => {
    const base = [...att(1, false, false, false), ...att(2, true, true, true, true, true), ...att(3, true, true, true, true)]
    expect(analyse([...base, ...att(4, false)]).hard).toBe(false)
    expect(analyse([...base, ...att(4, false, false, false)]).hard).toBe(true)
  })
})

describe('les mots difficiles reviennent plus souvent', () => {
  const cat = realCatalog()
  let n = 0
  beforeEach(() => {
    useDatabase('diff-' + n++)
  })

  it('la liste peut contenir plusieurs mots, qui en sortent chacun à son rythme', async () => {
    const ids = cat.items.slice(0, 4).map((i) => i.id)
    const finish = (id: string, d: number) => recordFinished({ id, isNew: true, needed: 0, correct: 3, errors: 3, cooldown: 0, introduced: true, done: true, remind: false, firstCorrect: false }, day(d))
    // Trois mots ratés souvent, un mot réussi.
    for (const id of ids.slice(0, 3)) {
      for (const ok of [false, true, false, true, false]) await recordAnswer(id, 'test', ok, 2000, undefined, day(1))
      await finish(id, 1)
    }
    for (const ok of [true, true, true]) await recordAnswer(ids[3], 'test', ok, 2000, undefined, day(1))
    await finish(ids[3], 1)
    expect(new Set(hardIds(await getDifficulties(), await getCards(), cat))).toEqual(new Set(ids.slice(0, 3)))
    expect((await getStats(cat, day(1))).hard).toHaveLength(3)
    // Le premier est bien réussi sur deux jours : il sort, les deux autres restent.
    for (const d of [2, 3]) for (let k = 0; k < 4; k++) await recordAnswer(ids[0], 'test', true, 1500, undefined, day(d))
    expect(new Set(hardIds(await getDifficulties(), await getCards(), cat))).toEqual(new Set(ids.slice(1, 3)))
  })

  it('un mot difficile revient chaque jour et doit être réussi 2 fois', async () => {
    const id = cat.items[0].id
    const easy = cat.items[1].id
    // Apprentissage le 1er décembre avec beaucoup d'erreurs pour le premier mot.
    for (const ok of [false, true, false, true, false, true, true, true]) await recordAnswer(id, 'test', ok, 2000, undefined, day(1))
    for (const ok of [true, true, true]) await recordAnswer(easy, 'test', ok, 2000, undefined, day(1))
    await recordFinished({ id, isNew: true, needed: 0, correct: 4, errors: 3, cooldown: 0, introduced: true, done: true, remind: false, firstCorrect: false }, day(1))
    await recordFinished({ id: easy, isNew: true, needed: 0, correct: 3, errors: 0, cooldown: 0, introduced: true, done: true, remind: false, firstCorrect: true }, day(1))

    const diff = await getDifficulties()
    let cards = await getCards()
    const hard = hardIds(diff, cards, cat)
    expect(hard).toEqual([id])
    expect((await getStats(cat, day(1))).hard).toEqual([id])

    // Le lendemain : révision, réussie. FSRS voudrait l'espacer, mais il revient le jour suivant.
    const ids = dueIds(cards, cat, day(2), new Set(hard))
    expect(ids[0]).toBe(id)
    let s = createReviewSession(ids, [], day(2).getTime(), new Set(hard))
    expect(s.items.find((i) => i.id === id)?.needed).toBe(HARD_REPS)
    s = answer(s, id, true, 1500, 'say').state
    await recordAnswer(id, 'say', true, 1500, undefined, day(2))
    const eff = answer(s, id, true, 1500, 'fr2pt')
    expect(eff.finished?.id).toBe(id)
    await recordAnswer(id, 'fr2pt', true, 1500, undefined, day(2))
    const rec = await recordFinished(eff.finished!, day(2))
    expect(new Date(rec.fsrs.due).getTime()).toBeLessThanOrEqual(day(3, 4).getTime())

    // Même s'il avait été planifié loin, un mot difficile pas encore vu aujourd'hui est à revoir.
    cards = await getCards()
    const far = { ...cards.get(id)!, fsrs: { ...cards.get(id)!.fsrs, due: day(20) } }
    cards.set(id, far)
    expect(dueIds(cards, cat, day(3), new Set([id]))).toContain(id)
    expect(dueIds(cards, cat, day(3), new Set())).not.toContain(id)
  })
})
