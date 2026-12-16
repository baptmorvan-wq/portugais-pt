// Fala regarde l'heure : révision « à chaud » (quelques heures après, sans nuit) contre vraie
// révision après une nuit. Cas de Baptiste : leçon à 17 h, nouveau mot à 21 h, autre leçon
// tout de suite (à chaud, ne compte pas), puis le lendemain (vrai rappel, compte).
import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { isHot, memoryDay, memoryState, type LoggedAttempt } from '../../src/core/memory'
import { createLesson, LESSON_MIN_OLD, LESSON_NEW, LESSON_NEW_EVENING, peekStep } from '../../src/core/session'
import { chooseType } from '../../src/core/exercises'
import { useDatabase } from '../../src/data/db'
import { dueIds, getProgress, hotIds, lessonParts, recordAnswer, recordFinished } from '../../src/data/repo'
import { realCatalog } from './helpers'

const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m, 0)
const a = (when: Date, correct = true, practice = false): LoggedAttempt => ({ at: when, correct, exercise: 'say', ...(practice ? { practice: true } : {}) })

describe('à chaud ou après une nuit', () => {
  it('le jour de Fala commence à 4 h', () => {
    expect(memoryDay(at(7, 1))).toBe(memoryDay(at(6, 21)))
    expect(memoryDay(at(7, 5))).toBe(memoryDay(at(6, 21)) + 1)
  })

  it('isHot : moins de 6 h, ou pas de nuit entre les deux', () => {
    expect(isHot(at(6, 21), at(6, 21, 5))).toBe(true)
    expect(isHot(at(6, 9), at(6, 20))).toBe(true) // même jour, pas de nuit
    expect(isHot(at(6, 23), at(7, 1))).toBe(true) // après minuit, mais avant 4 h
    expect(isHot(at(6, 23), at(7, 4, 30))).toBe(true) // une nuit trop courte : 5 h 30
    expect(isHot(at(6, 21), at(7, 8))).toBe(false) // le lendemain matin : vraie révision
  })

  it('appris à 21 h, revu à 21 h 10 et à 23 h 30 : rien ne compte ; le lendemain : 1 rappel', () => {
    const learned = at(6, 21)
    const hot = [a(at(6, 21, 10)), a(at(6, 23, 30))]
    expect(memoryState(learned, hot).recalls).toBe(0)
    expect(memoryState(learned, [...hot, a(at(7, 0, 30))]).recalls).toBe(0) // 0 h 30 : encore la nuit d'avant
    expect(memoryState(learned, [...hot, a(at(7, 9))]).recalls).toBe(1)
  })

  it('appris à 23 h, revu à 4 h 30 : moins de 6 h, ce n’est pas un vrai rappel', () => {
    expect(memoryState(at(6, 23), [a(at(7, 4, 30))]).recalls).toBe(0)
    // Mais un oubli à chaud reste un oubli.
    const m = memoryState(at(6, 9), [a(at(7, 9)), a(at(8, 9)), a(at(8, 23)), a(at(9, 4, 30), false)])
    expect(m.recalls).toBe(0)
  })
})

describe('leçon : à chaud, réveil et soir', () => {
  const ids = (p: string, n: number) => Array.from({ length: n }, (_, i) => `${p}${i}`)

  it('les mots appris il y a quelques heures reviennent à chaud, sans toucher au planning', () => {
    const s = createLesson({ due: [], practice: ids('p', 10), resume: [], fresh: ids('n', 5), hot: ['h0', 'h1'] }, at(6, 21, 30).getTime())
    const hot = s.items.filter((i) => i.hot)
    expect(hot.map((i) => i.id).sort()).toEqual(['h0', 'h1'])
    expect(hot.every((i) => i.practice)).toBe(true)
    expect(s.items).toHaveLength(LESSON_MIN_OLD)
  })

  it('le matin, les mots de la veille passent en premier, en « Dis-le de mémoire »', () => {
    const s = createLesson({ due: ['d0', 'w0', 'd1'], practice: [], resume: [], fresh: ids('n', 5), wake: ['w0'] }, at(7, 8).getTime())
    const st = peekStep(s)
    expect(st).toEqual({ kind: 'exercise', id: 'w0' })
    const si = s.items.find((i) => i.id === 'w0')!
    const item = realCatalog().items[0]
    expect(chooseType(item, si, 1, { audio: true, speech: true, typing: true }, () => 0.5)).toBe('say')
  })

  it('un nouveau mot de plus le soir', () => {
    const parts = { due: ['d0'], practice: [], resume: [], fresh: ids('n', 5) }
    expect(createLesson(parts, at(6, 9).getTime()).pending).toHaveLength(LESSON_NEW)
    expect(createLesson(parts, at(6, 21).getTime()).pending).toHaveLength(LESSON_NEW_EVENING)
  })
})

describe('dans l’app', () => {
  const cat = realCatalog()
  let n = 0
  beforeEach(() => {
    useDatabase('horloge-' + n++)
  })
  const finish = (id: string, at: Date) =>
    recordFinished({ id, isNew: true, needed: 0, correct: 3, errors: 0, cooldown: 0, introduced: true, done: true, remind: false, firstCorrect: true, firstMs: 1500, firstType: 'pt2fr' }, at)

  it('le scénario de Baptiste : 21 h nouveau mot, 21 h 15 à chaud, lendemain vraie révision', async () => {
    const id = cat.items[0].id
    await recordAnswer(id, 'pt2fr', true, 2000, undefined, at(6, 21))
    await finish(id, at(6, 21))

    // Leçon juste après : le mot n'est pas « à réviser », il revient à chaud.
    let p = await getProgress()
    expect(dueIds(p.cards, cat, at(6, 21, 15), new Set(), p.memory)).not.toContain(id)
    expect(hotIds(p.cards, cat, at(6, 21, 15))).toContain(id)
    const { parts } = await lessonParts(cat, at(6, 21, 15))
    expect(parts.hot).toContain(id)
    expect(parts.practice).not.toContain(id)
    await recordAnswer(id, 'say', true, 2000, undefined, at(6, 21, 20), true)

    // Le lendemain matin : vraie révision, en premier (rappel au réveil), plus à chaud.
    p = await getProgress()
    expect(hotIds(p.cards, cat, at(7, 8))).not.toContain(id)
    const next = await lessonParts(cat, at(7, 8))
    expect(next.parts.due).toContain(id)
    expect(next.parts.wake).toContain(id)
    await recordAnswer(id, 'say', true, 2000, undefined, at(7, 8))
    p = await getProgress()
    expect(p.memory.get(id)!.recalls).toBe(1)
  })
})
