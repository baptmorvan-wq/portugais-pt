import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { useDatabase, db } from '../../src/data/db'
import { dueIds, getCards, getProgress, getStats, nextNewIds, practiceIds, recordAnswer, recordFinished, recordIntro, recordLesson, recordPracticed } from '../../src/data/repo'
import { answer, createLearnSession, createPracticeSession, markIntroduced, peekStep } from '../../src/core/session'
import { memoryState, type LoggedAttempt, type MemoryState } from '../../src/core/memory'
import { pickPractice, waitsForGap, type PracticeCandidate } from '../../src/core/practice'
import { mulberry32 } from '../../src/core/rng'
import { realCatalog } from './helpers'

const cat = realCatalog()
let n = 0
beforeEach(() => {
  useDatabase('practice-' + n++)
})

async function learn(ids: string[], at: Date) {
  let s = createLearnSession(ids, ids.length, at.getTime())
  for (let g = 0; g < 400; g++) {
    const st = peekStep(s)
    if (st.kind === 'done') break
    if (st.kind === 'intro') {
      await recordIntro(st.id, at)
      s = markIntroduced(s, st.id)
    } else if (st.kind === 'exercise') {
      await recordAnswer(st.id, 'test', true, 2000, undefined, at)
      const eff = answer(s, st.id, true, 2000)
      s = eff.state
      if (eff.finished) await recordFinished(eff.finished, at)
    } else s = { ...s, step: s.step + 1, lastMatchStep: s.step + 1, items: s.items.map((i) => ({ ...i, remind: false })) }
  }
}

/** Joue une leçon d'entraînement comme le fait l'écran de session. */
async function playPractice(ids: string[], at: Date) {
  let s = createPracticeSession(ids, at.getTime())
  for (let g = 0; g < 400; g++) {
    const st = peekStep(s)
    if (st.kind === 'done') break
    if (st.kind === 'exercise') {
      await recordAnswer(st.id, 'say', true, 2000, undefined, at, true)
      const eff = answer(s, st.id, true, 2000)
      s = eff.state
      if (eff.finished) await recordPracticed(at)
    } else s = { ...s, step: s.step + 1, lastMatchStep: s.step + 1, items: s.items.map((i) => ({ ...i, remind: false })) }
  }
  await recordLesson(at)
}

const day = (d: number, h = 19) => new Date(2026, 11, d, h, 0, 0)
const att = (d: number, correct: boolean, practice = false): LoggedAttempt => ({ at: day(d), correct, exercise: 'pt2fr', practice })

describe('leçons d’entraînement libre', () => {
  it('le cas de Baptiste : mots appris, révisions faites, il peut quand même lancer des leçons', async () => {
    const ten = nextNewIds(await getCards(), cat, 10)
    await learn(ten, day(2))
    // Le soir même : rien à réviser, mais une leçon est possible.
    let p = await getProgress()
    expect(dueIds(p.cards, cat, day(2, 21))).toEqual([])
    const lesson = practiceIds(p, cat, 10, day(2, 21), mulberry32(1))
    expect(lesson.length).toBe(10)
    expect(new Set(lesson)).toEqual(new Set(ten))

    const before = new Map([...p.cards].map(([id, c]) => [id, new Date(c.fsrs.due).getTime()]))
    await playPractice(lesson, day(2, 21))
    await playPractice(practiceIds(await getProgress(), cat, 10, day(2, 22), mulberry32(2)), day(2, 22))

    // Le planning des révisions n'a pas bougé : les mots reviennent bien le lendemain.
    p = await getProgress()
    for (const [id, due] of before) expect(new Date(p.cards.get(id)!.fsrs.due).getTime()).toBe(due)
    expect(dueIds(p.cards, cat, day(3, 9)).length).toBe(10)

    const stats = await getStats(cat, day(2, 23))
    expect(stats.today.lessons).toBe(2)
    expect(stats.today.practiced).toBe(20)
    expect(stats.today.reviewed).toBe(0)
  })

  it('n’inclut ni les mots à réviser aujourd’hui ni les mots pas encore appris', async () => {
    const five = nextNewIds(await getCards(), cat, 5)
    await learn(five.slice(0, 3), day(2))
    await learn(five.slice(3), day(3))
    await recordIntro('v.dar', day(3)) // vu mais pas validé
    const p = await getProgress()
    const due = dueIds(p.cards, cat, day(3, 20))
    expect(due.length).toBe(3)
    const lesson = practiceIds(p, cat, 10, day(3, 20), mulberry32(3))
    expect(lesson.sort()).toEqual(five.slice(3).sort())
  })

  it('ne propose rien tant qu’aucun mot n’est appris', async () => {
    expect(practiceIds(await getProgress(), cat, 10, day(2), mulberry32(1))).toEqual([])
  })

  it('les réponses d’entraînement sont marquées dans le journal', async () => {
    await recordAnswer('v.por', 'say', true, 1000, undefined, day(2), true)
    await recordAnswer('v.por', 'say', true, 1000, undefined, day(2))
    const logs = await db.logs.toArray()
    expect(logs.map((l) => !!l.practice)).toEqual([true, false])
  })
})

describe('niveau de mémoire et entraînement', () => {
  it('une réussite en entraînement ne compte pas comme rappel prouvé', () => {
    const m = memoryState(day(1), [att(1, true), att(2, true, true), att(3, true, true)])
    expect(m.recalls).toBe(0)
  })

  it('l’écart repart du jour d’entraînement (le mot a été vu)', () => {
    const m = memoryState(day(1), [att(1, true), att(5, true, true), att(9, true)])
    expect(m.recalls).toBe(1)
    expect(m.longestGap).toBe(4)
  })

  it('une erreur en entraînement montre que le mot est oublié', () => {
    const m = memoryState(day(1), [att(1, true), att(2, true), att(3, false, true)])
    expect(m.recalls).toBe(0)
  })
})

describe('choix des mots d’une leçon', () => {
  const mem = (level: MemoryState['level'], recalls: number, longestGap: number): MemoryState => ({ level, recalls, longestGap, produced: false })
  const cand = (id: string, extra: Partial<PracticeCandidate> = {}): PracticeCandidate => ({ id, hard: false, errRatio: 0, retrievability: 0.9, seenToday: false, ...extra })

  it('protège les mots qui attendent un long écart pour monter de niveau', () => {
    expect(waitsForGap(mem('court', 0, 0))).toBe(false)
    expect(waitsForGap(mem('court', 2, 3))).toBe(true)
    expect(waitsForGap(mem('long', 3, 8))).toBe(true)
    expect(waitsForGap(mem('maitrise', 4, 21))).toBe(false)
    const out = pickPractice([cand('a', { memory: mem('court', 2, 3) }), cand('b'), cand('c')], 2, mulberry32(1))
    expect(out.sort()).toEqual(['b', 'c'])
    // … sauf s'il n'y a rien d'autre à travailler.
    expect(pickPractice([cand('a', { memory: mem('court', 2, 3) })], 2, mulberry32(1))).toEqual(['a'])
  })

  it('les mots fragiles d’abord, ceux déjà vus aujourd’hui en dernier', () => {
    const list = [cand('vu', { seenToday: true, hard: true }), cand('ok'), cand('fragile', { hard: true, lastCorrect: false, retrievability: 0.5 })]
    expect(pickPractice(list, 3, mulberry32(4))).toEqual(['fragile', 'ok', 'vu'])
  })

  it('deux leçons de suite ne sont pas identiques', () => {
    const list = Array.from({ length: 40 }, (_, i) => cand('m' + i))
    expect(pickPractice(list, 10, mulberry32(1))).not.toEqual(pickPractice(list, 10, mulberry32(2)))
  })
})
