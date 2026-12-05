import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { consolidationDue, effectiveDue, memoryState, nextStepHint, type LoggedAttempt } from '../../src/core/memory'
import { useDatabase } from '../../src/data/db'
import { dueIds, getProgress, getStats, recordAnswer, recordFinished } from '../../src/data/repo'
import { realCatalog } from './helpers'

// Jour d du mois de décembre 2026 (au-delà de 31 : janvier), à 19 h.
const day = (d: number, h = 19) => new Date(2026, 11, d, h, 0, 0)
const att = (d: number, ...res: boolean[]): LoggedAttempt[] =>
  res.map((correct, i) => ({ at: new Date(day(d).getTime() + i * 60000), correct, exercise: 'pt2fr' }))
const prod = (d: number): LoggedAttempt[] => [{ at: day(d), correct: true, exercise: 'fr2pt' }]

describe('niveau de mémoire prouvé', () => {
  it('le cas de Baptiste : appris hier, réussi aujourd’hui = encore court terme', () => {
    const m = memoryState(day(1), [...att(1, true, true, true), ...att(2, true, true)])
    expect(m.level).toBe('court')
    expect(m.recalls).toBe(1)
    expect(m.longestGap).toBe(1)
  })

  it('réussir 10 fois le même soir ne compte pas', () => {
    expect(memoryState(day(1), att(1, ...Array(10).fill(true))).recalls).toBe(0)
  })

  it('3 rappels d’affilée sans écart d’une semaine : pas encore long terme', () => {
    const m = memoryState(day(1), [...att(1, true), ...att(2, true), ...att(5, true), ...att(8, true)])
    expect(m.recalls).toBe(3)
    expect(m.level).toBe('court')
  })

  it('long terme après 1, 3 puis 7 jours', () => {
    const m = memoryState(day(1), [...att(1, true), ...att(2, true), ...att(5, true), ...att(12, true)])
    expect(m.level).toBe('long')
    expect(m.longestGap).toBe(7)
  })

  it('seule la première réponse de la journée compte, et un oubli remet à zéro', () => {
    // Le jour 12, première réponse fausse puis juste : c'est un oubli.
    const m = memoryState(day(1), [...att(1, true), ...att(2, true), ...att(5, true), ...att(12, false, true, true)])
    expect(m.level).toBe('court')
    expect(m.recalls).toBe(0)
  })

  it('un mot difficile n’est jamais long terme', () => {
    expect(memoryState(day(1), [...att(1, true), ...att(2, true), ...att(5, true), ...att(12, true)], true).level).toBe('court')
  })

  it('maîtrisé : 4 rappels dont un après 3 semaines, et au moins une production', () => {
    const base = [...att(1, true), ...att(2, true), ...att(5, true), ...att(12, true)]
    expect(memoryState(day(1), [...base, ...att(33, true)]).level).toBe('long')
    const m = memoryState(day(1), [...base, ...prod(33)])
    expect(m.level).toBe('maitrise')
    expect(nextStepHint(m)).toContain('Maîtrisé')
  })

  it('plafond de consolidation : 1, 3 puis 7 jours après le dernier passage', () => {
    const gap = (a: LoggedAttempt[]) => {
      const m = memoryState(day(1), a)
      return Math.round((consolidationDue(m)!.getTime() - new Date(2026, 11, 1).getTime()) / 86400000)
    }
    expect(gap(att(1, true))).toBe(1) // lendemain
    expect(gap([...att(1, true), ...att(2, true)])).toBe(2 + 3 - 1)
    expect(gap([...att(1, true), ...att(2, true), ...att(5, true)])).toBe(5 + 7 - 1)
    const long = memoryState(day(1), [...att(1, true), ...att(2, true), ...att(5, true), ...att(12, true)])
    expect(consolidationDue(long)).toBeUndefined()
    const far = new Date(2027, 0, 1)
    expect(effectiveDue(far, long)).toEqual(far)
  })
})

describe('dans l’app', () => {
  const cat = realCatalog()
  let n = 0
  beforeEach(() => {
    useDatabase('memory-' + n++)
  })

  const finish = (id: string, isNew: boolean, at: Date) =>
    recordFinished({ id, isNew, needed: 0, correct: 1, errors: 0, cooldown: 0, introduced: true, done: true, remind: false, firstCorrect: true, firstMs: 1500, firstType: 'fr2pt' }, at)

  it('un mot réussi le lendemain revient 3 jours après, même si FSRS prévoit plus loin', async () => {
    const id = cat.items[0].id
    await recordAnswer(id, 'pt2fr', true, 2000, undefined, day(1))
    await finish(id, true, day(1))
    await recordAnswer(id, 'fr2pt', true, 1500, undefined, day(2))
    await finish(id, false, day(2))

    const { cards, memory } = await getProgress()
    // FSRS (réponse rapide et produite = Facile) planifie bien au-delà de 3 jours…
    expect(new Date(cards.get(id)!.fsrs.due).getTime()).toBeGreaterThan(day(6).getTime())
    expect(memory.get(id)!.level).toBe('court')
    // … mais le mot revient le 5.
    expect(dueIds(cards, cat, day(4), new Set(), memory)).not.toContain(id)
    expect(dueIds(cards, cat, day(5, 9), new Set(), memory)).toContain(id)

    const stats = await getStats(cat, day(2, 20))
    expect(stats.byMastery.court).toBe(1)
    expect(stats.byMastery.long).toBe(0)
  })
})

describe('leçon d’entraînement et planning', () => {
  it('une réussite en leçon ne repousse pas la prochaine révision prévue', () => {
    const practice: LoggedAttempt[] = [{ at: day(3), correct: true, exercise: 'pt2fr', practice: true }]
    const sans = memoryState(day(1), [...att(1, true), ...att(2, true)])
    const avec = memoryState(day(1), [...att(1, true), ...att(2, true), ...practice])
    expect(consolidationDue(avec)!.getTime()).toBe(consolidationDue(sans)!.getTime())
  })
})
