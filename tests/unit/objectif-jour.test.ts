import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { BACKLOG, DAILY_NEW, DAILY_NEW_LOW, dailyGoal } from '../../src/core/daily'
import { answer, applyTriage, createLesson, markIntroduced, LESSON_NEW, peekStep, TRIAGE_SIZE } from '../../src/core/session'
import { chooseType } from '../../src/core/exercises'
import { useDatabase } from '../../src/data/db'
import { dueIds, getProgress, getStats, lessonParts, recordAnswer, recordFinished } from '../../src/data/repo'
import { realCatalog } from './helpers'

const ids = (p: string, n: number) => Array.from({ length: n }, (_, i) => `${p}${i}`)
const day = (learned: number, correct = 0, wrong = 0, known = 0, reviewed = 0) => ({ learned, known, reviewed, correct, wrong })

describe('objectif du jour', () => {
  it('10 nouveaux mots par jour, les mots déjà connus ne comptent pas', () => {
    expect(dailyGoal(undefined, undefined, 0, 400).newLeft).toBe(DAILY_NEW)
    const g = dailyGoal(day(12, 20, 2, 4), undefined, 0, 400)
    expect(g.newDone).toBe(8)
    expect(g.newLeft).toBe(2)
    expect(g.done).toBe(false)
  })
  it('la journée est finie quand les révisions sont faites et le plafond atteint', () => {
    const g = dailyGoal(day(10, 30, 3, 0, 15), undefined, 0, 400)
    expect(g).toMatchObject({ reviewsDone: 15, reviewsTotal: 15, newLeft: 0, done: true })
    expect(dailyGoal(day(10, 30, 3, 0, 15), undefined, 2, 400).done).toBe(false)
  })
  it('veille difficile (< 80 %) : plafond réduit ; trop de révisions en retard : pas de nouveaux mots', () => {
    expect(dailyGoal(undefined, day(10, 14, 6), 0, 400)).toMatchObject({ newCap: DAILY_NEW_LOW, reduced: true })
    expect(dailyGoal(undefined, day(1, 3, 2), 0, 400).reduced).toBe(false) // trop peu de réponses pour juger
    expect(dailyGoal(undefined, undefined, BACKLOG + 1, 400)).toMatchObject({ paused: true, newLeft: 0, done: false })
  })
  it('la leçon respecte le plafond restant', () => {
    expect(createLesson({ due: ['d0'], practice: [], resume: [], fresh: ids('n', 5) }, 1, new Set(), 1).pending).toEqual(['n0'])
    const s = createLesson({ due: ['d0'], practice: [], resume: ['r0'], fresh: ids('n', 5), triage: ids('n', 8) }, 1, new Set(), 0)
    expect(s.pending).toEqual(['r0'])
    expect(s.triage).toBeUndefined()
  })
})

describe('« Je connais déjà »', () => {
  const lesson = () => createLesson({ due: ['d0'], practice: [], resume: [], fresh: ids('n', 13), triage: ids('n', TRIAGE_SIZE) }, 1)
  it('le tri passe avant tout, puis les mots cochés sont vérifiés par un rappel « Dis-le »', () => {
    const s = lesson()
    expect(peekStep(s)).toEqual({ kind: 'triage', ids: ids('n', TRIAGE_SIZE) })
    const t = applyTriage(s, ['n0', 'n2'])
    expect(t.triage).toBeUndefined()
    // Les nouveaux mots de la leçon sont pris parmi ceux qu'on ne connaît pas.
    expect(t.pending).toEqual(['n1', 'n3', 'n4'].slice(0, LESSON_NEW))
    expect(peekStep(t)).toEqual({ kind: 'exercise', id: 'n0' })
    const si = t.items.find((i) => i.id === 'n0')!
    const item = { id: 'n0', fr: 'x', pt: 'y', kind: 'nom', rank: 1, level: 'A2', themes: [], ex: { pt: 'y', fr: 'x' } } as const
    expect(chooseType({ ...item, themes: [] }, si, 0, { audio: true, speech: true, typing: true }, () => 0.1)).toBe('say')
  })
  it('passer le tri garde la leçon telle quelle', () => {
    const t = applyTriage(lesson(), [])
    expect(t.pending).toEqual(ids('n', LESSON_NEW))
    expect(t.items).toHaveLength(1)
  })
  it('rappel réussi : le mot est validé en une fois ; raté : il redevient un mot nouveau', () => {
    let t = applyTriage(lesson(), ['n0', 'n1'])
    const ok = answer(t, 'n0', true, 1500, 'say')
    expect(ok.finished?.known).toBe(true)
    t = answer(ok.state, 'n1', false, 3000, 'say').state
    const n1 = t.items.find((i) => i.id === 'n1')!
    expect(n1).toMatchObject({ isNew: true, introduced: false, errors: 0 })
    expect(n1.known).toBeFalsy()
    expect(peekStep(t)).toEqual({ kind: 'intro', id: 'n1' })
    t = markIntroduced(t, 'n1')
    // Son premier exercice vient après un autre mot (la fiche n'est plus sous les yeux).
    const between = peekStep(t)
    expect(between).not.toEqual({ kind: 'exercise', id: 'n1' })
    if (between.kind === 'exercise') t = answer(t, between.id, true, 1500, 'say').state
    expect(peekStep(t)).toEqual({ kind: 'exercise', id: 'n1' })
  })
})

describe('mot déjà connu enregistré', () => {
  const cat = realCatalog()
  let n = 0
  beforeEach(() => {
    useDatabase('objectif-' + n++)
  })
  it('première révision dans 3 jours, déjà un rappel compté, hors du plafond', async () => {
    const now = new Date('2026-12-07T10:00:00')
    const { parts, goal } = await lessonParts(cat, now)
    expect(goal.newLeft).toBe(DAILY_NEW)
    let s = createLesson(parts, now.getTime(), new Set(), goal.newLeft)
    const id = s.triage![0]
    s = applyTriage(s, [id])
    await recordAnswer(id, 'say', true, 1500, undefined, now)
    const eff = answer(s, id, true, 1500, 'say')
    const rec = await recordFinished(eff.finished!, now)
    expect(rec.known).toBe(true)
    expect(new Date(rec.fsrs.due).toDateString()).toBe(new Date('2026-12-10T04:00:00').toDateString())
    const p = await getProgress()
    expect(p.memory.get(id)?.recalls).toBe(1)
    // Pas à revoir demain ni après-demain, mais dans 3 jours.
    expect(dueIds(p.cards, cat, new Date('2026-12-08T10:00:00'), new Set(), p.memory)).not.toContain(id)
    expect(dueIds(p.cards, cat, new Date('2026-12-09T10:00:00'), new Set(), p.memory)).not.toContain(id)
    expect(dueIds(p.cards, cat, new Date('2026-12-10T10:00:00'), new Set(), p.memory)).toContain(id)
    const st = await getStats(cat, now)
    expect(st.learned).toBe(1)
    expect(st.goal.newDone).toBe(0)
    expect(st.goal.newLeft).toBe(DAILY_NEW)
  })
})
