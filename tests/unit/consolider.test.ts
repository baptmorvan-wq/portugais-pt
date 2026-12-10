import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { consolidation, newWordsAfterConsolidation, shakyToday, SHAKY_NEW, SHAKY_STOP } from '../../src/core/consolidate'
import { isTransparent } from '../../src/core/transparent'
import { buildExercise, quietType } from '../../src/core/exercises'
import { createLesson } from '../../src/core/session'
import { useDatabase } from '../../src/data/db'
import { getStats, lessonParts, recordAnswer, recordFinished } from '../../src/data/repo'
import { mulberry32 } from '../../src/core/rng'
import { realCatalog } from './helpers'

const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m)
const cat = realCatalog()
const find = (pt: string) => cat.items.find((i) => i.pt === pt)!

describe('mots transparents : jamais dans « Je connais déjà »', () => {
  it('difícil, importante, a porta sont transparents ; casa, perceber, as expressions non', () => {
    for (const pt of ['difícil', 'importante', 'a porta', 'o problema', 'rápido']) expect(isTransparent(find(pt)), pt).toBe(true)
    for (const pt of ['perceber', 'tirar', 'pôr', 'fazer']) expect(isTransparent(find(pt)), pt).toBe(false)
    expect(isTransparent({ pt: 'Com licença', fr: 'Pardon', kind: 'expression' })).toBe(false)
  })
})

describe('écoute : entendre le mot et choisir son sens', () => {
  it('les choix sont en français, la réponse est le sens', () => {
    const it0 = find('difícil')
    const ex = buildExercise('listen', it0, cat.items, mulberry32(3))
    expect(ex.audio).toBe(it0.pt)
    expect(ex.answer).toBe(it0.fr)
    expect(ex.choices).toContain(it0.fr)
    expect(ex.choices).not.toContain(it0.pt)
  })
  it('sans son : lire le mot et choisir son sens', () => {
    expect(quietType('listen', { audio: false, speech: true, typing: true })).toBe('pt2fr')
  })
})

describe('mot fragile aujourd\'hui', () => {
  const a = (h: number, m: number, correct: boolean) => ({ at: at(10, h, m), correct })
  it('raté puis réussi juste après (même leçon) : encore fragile ; réussi dans une autre leçon : consolidé', () => {
    expect(shakyToday([a(9, 0, false), a(9, 1, true)], at(10, 9, 5))).toBe(true)
    expect(shakyToday([a(9, 0, false), a(9, 1, true), a(9, 20, true)], at(10, 9, 30))).toBe(false)
    expect(shakyToday([a(9, 0, true)], at(10, 9, 30))).toBe(false)
  })
  it('les erreurs pendant l’apprentissage du mot ne comptent pas', () => {
    expect(shakyToday([a(9, 0, false), a(9, 1, true)], at(10, 9, 5), at(10, 9, 2))).toBe(false)
  })
  it('combien de nouveaux mots', () => {
    expect(newWordsAfterConsolidation({ waiting: ['x'], shaky: [] }, 4)).toBe(0)
    expect(newWordsAfterConsolidation({ waiting: [], shaky: Array(SHAKY_STOP).fill('x') }, 4)).toBe(0)
    expect(newWordsAfterConsolidation({ waiting: [], shaky: ['x'] }, 4)).toBe(SHAKY_NEW)
    expect(newWordsAfterConsolidation({ waiting: [], shaky: [] }, 4)).toBe(4)
  })
  it('un mot déjà retrouvé après une nuit n’attend plus', () => {
    const cards = [{ id: 'a', learnedAt: at(9, 20), lastSeen: at(9, 20) }]
    expect(consolidation(cards, new Map(), new Map(), at(10, 9)).waiting).toEqual(['a'])
    const mem = new Map([['a', { level: 'court' as const, recalls: 1, longestGap: 1, produced: true }]])
    expect(consolidation(cards, mem, new Map(), at(10, 9)).waiting).toEqual([])
    // Trop ancien (plus de 3 jours) : ce sont les révisions normales qui s'en occupent.
    expect(consolidation([{ id: 'b', learnedAt: at(5, 20) }], new Map(), new Map(), at(10, 9)).waiting).toEqual([])
  })
})

describe('consolider avant d’apprendre de nouveaux mots (scénario de Baptiste)', () => {
  let n = 0
  beforeEach(() => {
    useDatabase('consolider-' + n++)
  })
  const learn = async (id: string, when: Date) => {
    await recordAnswer(id, 'say', true, 1500, undefined, when)
    await recordFinished({ id, isNew: true, needed: 0, correct: 3, errors: 0, cooldown: 0, introduced: true, done: true, remind: false, firstCorrect: true, firstMs: 1500, firstType: 'say' }, when)
  }

  it('les mots de la veille d’abord, sans nouveaux mots ; puis les nouveaux mots reviennent', async () => {
    const words = cat.items.filter((i) => i.kind !== 'forme').slice(0, 10).map((i) => i.id)
    for (const id of words) await learn(id, at(9, 20))

    // Matin : 10 mots d'hier à revoir, la leçon n'en prend que 8 et pas de nouveau mot.
    let lp = await lessonParts(cat, at(10, 8))
    expect(lp.consolidation.waiting).toHaveLength(10)
    expect(lp.maxNew).toBe(0)
    expect(lp.goal).toMatchObject({ paused: true, consolidating: true, newLeft: 0, done: false })
    let s = createLesson(lp.parts, at(10, 8).getTime(), lp.hard, lp.maxNew)
    expect(s.pending).toHaveLength(0)
    expect(s.items.slice(0, 8).every((i) => words.includes(i.id))).toBe(true)

    // Les 8 premiers revus et réussis ; il en reste 2 : toujours pas de nouveau mot.
    const first = s.items.filter((i) => words.includes(i.id)).map((i) => i.id)
    for (const id of first) await learn(id, at(10, 8, 5))
    lp = await lessonParts(cat, at(10, 8, 20))
    expect(lp.consolidation.waiting).toHaveLength(10 - first.length)
    expect(lp.maxNew).toBe(0)

    // Tous revus et réussis : les nouveaux mots reviennent.
    for (const id of lp.consolidation.waiting) await learn(id, at(10, 8, 25))
    lp = await lessonParts(cat, at(10, 8, 40))
    expect(lp.consolidation).toEqual({ waiting: [], shaky: [] })
    expect(lp.maxNew).toBeGreaterThan(0)
    s = createLesson(lp.parts, at(10, 8, 40).getTime(), lp.hard, lp.maxNew)
    expect(s.pending.length).toBeGreaterThan(0)
    expect((await getStats(cat, at(10, 8, 40))).goal.paused).toBe(false)
  })

  it('3 mots ratés ce matin : retravaillés à chaud dans la leçon suivante, sans nouveau mot', async () => {
    const words = cat.items.filter((i) => i.kind !== 'forme').slice(0, 3).map((i) => i.id)
    for (const id of words) await learn(id, at(9, 20))
    for (const id of words) {
      await recordAnswer(id, 'say', false, 3000, undefined, at(10, 8))
      await recordAnswer(id, 'say', true, 2000, undefined, at(10, 8, 1))
    }
    let lp = await lessonParts(cat, at(10, 8, 10))
    expect(lp.consolidation.shaky.sort()).toEqual([...words].sort())
    expect(lp.maxNew).toBe(0)
    expect(lp.parts.hot).toEqual(expect.arrayContaining(words))
    // Réussis dans cette leçon-là : les nouveaux mots reviennent.
    for (const id of words) await recordAnswer(id, 'say', true, 2000, undefined, at(10, 8, 15), true)
    lp = await lessonParts(cat, at(10, 8, 20))
    expect(lp.consolidation.shaky).toEqual([])
    expect(lp.maxNew).toBeGreaterThan(0)
  })

  it('le tri « Je connais déjà » ne propose aucun mot transparent', async () => {
    const lp = await lessonParts(cat, at(10, 8))
    expect(lp.parts.triage!.length).toBeGreaterThan(0)
    for (const id of lp.parts.triage!) expect(isTransparent(cat.byId.get(id)!), cat.byId.get(id)!.pt).toBe(false)
  })
})

describe('mots transparents : consolidation plus rapide', () => {
  let n = 0
  beforeEach(() => {
    useDatabase('transparent-' + n++)
  })
  it('difícil réussi sans faute : lendemain, lendemain, puis 7 jours → long terme en 9 jours', async () => {
    const { dueIds, getProgress } = await import('../../src/data/repo')
    const tr = find('difícil').id
    const op = find('perceber').id
    for (const id of [tr, op]) {
      await recordAnswer(id, 'say', true, 1500, undefined, at(1, 10))
      await recordFinished({ id, isNew: true, needed: 0, correct: 3, errors: 0, cooldown: 0, introduced: true, done: true, remind: false, firstCorrect: true, firstMs: 1500, firstType: 'say' }, at(1, 10))
    }
    const review = async (id: string, d: number) => {
      await recordAnswer(id, 'say', true, 1500, undefined, at(d, 10))
      await recordFinished({ id, isNew: false, needed: 0, correct: 1, errors: 0, cooldown: 0, introduced: true, done: true, remind: false, firstCorrect: true, firstMs: 1500, firstType: 'say' }, at(d, 10))
    }
    const due = async (d: number) => {
      const p = await getProgress()
      return dueIds(p.cards, cat, at(d, 10), new Set(), p.memory)
    }
    expect(await due(2)).toEqual(expect.arrayContaining([tr, op]))
    await review(tr, 2)
    await review(op, 2)
    // 1 rappel : le mot transparent revient dès le lendemain, l'autre au plus tard dans 3 jours.
    expect(await due(3)).toContain(tr)
    await review(tr, 3)
    const p = await getProgress()
    expect(p.memory.get(tr)!.fast).toBe(true)
    expect(p.memory.get(op)!.fast).toBeFalsy()
    // Puis 7 jours : long terme le 10 (9 jours après l'apprentissage).
    expect(await due(9)).not.toContain(tr)
    await review(tr, 10)
    expect((await getProgress()).memory.get(tr)!.level).toBe('long')
  })
})
