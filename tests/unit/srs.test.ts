import { describe, expect, it } from 'vitest'
import { applyGrade, gradeFromOutcome, isDue, mastery, newCardRecord, Rating, reviewPriority, tomorrowMorning } from '../../src/core/srs'

const day = 86400000

describe('FSRS adapté', () => {
  it('un mot appris aujourd’hui revient le lendemain', () => {
    const now = new Date('2026-12-02T19:00:00')
    const rec = applyGrade(newCardRecord('x', now), Rating.Good, now)
    expect(rec.learnedAt).toEqual(now)
    expect(new Date(rec.fsrs.due).getTime()).toBe(tomorrowMorning(now).getTime())
    expect(isDue(rec, new Date('2026-12-02T23:59:00'))).toBe(false)
    expect(isDue(rec, new Date('2026-12-03T08:00:00'))).toBe(true)
  })

  it('un mot réussi revient de plus en plus tard, un mot raté revient vite', () => {
    let t = new Date('2026-01-01T10:00:00')
    let good = applyGrade(newCardRecord('a', t), Rating.Good, t)
    let bad = applyGrade(newCardRecord('b', t), Rating.Good, t)
    const intervals: number[] = []
    for (let i = 0; i < 4; i++) {
      t = new Date(new Date(good.fsrs.due).getTime() + 1000)
      const before = t.getTime()
      good = applyGrade(good, Rating.Good, t)
      intervals.push((new Date(good.fsrs.due).getTime() - before) / day)
    }
    for (let i = 1; i < intervals.length; i++) expect(intervals[i]).toBeGreaterThan(intervals[i - 1])

    const t2 = new Date(new Date(bad.fsrs.due).getTime() + 1000)
    bad = applyGrade(bad, Rating.Again, t2)
    expect((new Date(bad.fsrs.due).getTime() - t2.getTime()) / day).toBeLessThanOrEqual(1.01)
    expect(bad.fsrs.lapses).toBe(1)
  })

  it('un mot maîtrisé ne disparaît jamais du système', () => {
    let t = new Date('2026-01-01T10:00:00')
    let rec = applyGrade(newCardRecord('a', t), Rating.Easy, t)
    for (let i = 0; i < 12; i++) {
      t = new Date(new Date(rec.fsrs.due).getTime() + 1000)
      rec = applyGrade(rec, Rating.Easy, t)
    }
    expect(mastery(rec)).toBe('maitrise')
    expect(new Date(rec.fsrs.due).getTime() - t.getTime()).toBeLessThanOrEqual(366 * day)
  })

  it('traduit le comportement en note', () => {
    expect(gradeFromOutcome(true, { firstCorrect: true, errors: 0, ms: 3000 })).toBe(Rating.Good)
    expect(gradeFromOutcome(true, { firstCorrect: false, errors: 2, ms: 3000 })).toBe(Rating.Again)
    expect(gradeFromOutcome(false, { firstCorrect: false, errors: 1, ms: 3000 })).toBe(Rating.Again)
    expect(gradeFromOutcome(false, { firstCorrect: true, errors: 0, ms: 1500, recall: true })).toBe(Rating.Easy)
    expect(gradeFromOutcome(false, { firstCorrect: true, errors: 0, ms: 1500 })).toBe(Rating.Good)
    expect(gradeFromOutcome(false, { firstCorrect: true, errors: 0, ms: 20000 })).toBe(Rating.Hard)
  })

  it('les mots difficiles passent en priorité', () => {
    const now = new Date('2026-01-05T10:00:00')
    const t = new Date('2026-01-01T10:00:00')
    const easy = { ...applyGrade(newCardRecord('a', t), Rating.Good, t), correct: 5, wrong: 0, lastCorrect: true }
    const hard = { ...applyGrade(newCardRecord('b', t), Rating.Again, t), correct: 1, wrong: 4, lastCorrect: false }
    expect(reviewPriority(hard, now)).toBeGreaterThan(reviewPriority(easy, now))
  })
})
