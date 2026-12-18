import { describe, expect, it } from 'vitest'
import { createLesson, LESSON_MIN_OLD, LESSON_NEW, LESSON_REVIEWS, progress } from '../../src/core/session'

const ids = (p: string, n: number) => Array.from({ length: n }, (_, i) => `${p}${i}`)

describe('leçon du jour', () => {
  it('révisions (au plus LESSON_REVIEWS) + nouveaux mots signalés', () => {
    const s = createLesson({ due: ids('d', 12), practice: ids('p', 10), resume: [], fresh: ids('n', 5) }, 1)
    expect(s.lesson).toBe(true)
    expect(s.items).toHaveLength(LESSON_REVIEWS)
    expect(s.items.every((i) => !i.isNew && !i.practice)).toBe(true)
    expect(s.pending).toEqual(ids('n', LESSON_NEW))
    expect(progress(s).total).toBe(LESSON_REVIEWS + LESSON_NEW * 3)
  })
  it('peu de révisions : complétée par des mots appris à retravailler (planning inchangé)', () => {
    const s = createLesson({ due: ['d0', 'd1'], practice: ['d1', ...ids('p', 10)], resume: [], fresh: ids('n', 5) }, 1)
    expect(s.items).toHaveLength(LESSON_MIN_OLD)
    expect(s.items.filter((i) => i.practice).map((i) => i.id).sort()).toEqual(ids('p', LESSON_MIN_OLD - 2))
  })
  it('premier jour : 5 nouveaux mots ; les mots commencés passent en premier', () => {
    expect(createLesson({ due: [], practice: [], resume: [], fresh: ids('n', 5) }, 1).pending).toHaveLength(5)
    const s = createLesson({ due: ['d0'], practice: [], resume: ['r0'], fresh: ids('n', 5) }, 1)
    expect(s.pending).toEqual(['r0', ...ids('n', LESSON_NEW - 1)])
  })
})
