import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { adviceFor, bilanMonday, bilanOffered, computeWeekly, weekKey, weekLabel, type WeekLog } from '../../src/core/weekly'
import { newCardRecord, applyGrade, Rating, type CardRecord } from '../../src/core/srs'
import { useDatabase, db } from '../../src/data/db'
import { getWeekly, markWeeklySeen, weeklyWaiting } from '../../src/data/repo'
import { realCatalog } from './helpers'

// Semaine du lundi 7 au dimanche 13 décembre 2026.
const at = (d: number, h = 19) => new Date(2026, 11, d, h, 0, 0)
const catalog = realCatalog()
const [a, b, c, d, e] = catalog.items.filter((i) => i.kind !== 'forme')

function learned(id: string, day: number): CardRecord {
  return applyGrade(newCardRecord(id, at(day)), Rating.Good, at(day))
}

describe('bilan de la semaine', () => {
  const cards = new Map([
    [a.id, learned(a.id, 1)],
    [b.id, learned(b.id, 8)],
    [c.id, learned(c.id, 8)],
    [d.id, learned(d.id, 3)],
  ])
  const logs: WeekLog[] = [
    // a : appris le 1er, retrouvé à froid le 9 (8 jours plus tard) puis le 11.
    { itemId: a.id, at: at(1), exercise: 'pt2fr', correct: true },
    { itemId: a.id, at: at(9), exercise: 'fr2pt', correct: true },
    { itemId: a.id, at: at(11), exercise: 'type', correct: true },
    // b : appris le 8 ; même soir (à chaud), puis retrouvé le 9.
    { itemId: b.id, at: at(8), exercise: 'pt2fr', correct: true },
    { itemId: b.id, at: at(8, 21), exercise: 'pt2fr', correct: true },
    { itemId: b.id, at: at(9), exercise: 'listen', correct: true },
    // c : appris le 8, raté à froid le 10 puis le 12 : il résiste.
    { itemId: c.id, at: at(8), exercise: 'pt2fr', correct: true },
    { itemId: c.id, at: at(10), exercise: 'fr2pt', correct: false },
    { itemId: c.id, at: at(10, 20), exercise: 'fr2pt', correct: true },
    { itemId: c.id, at: at(12), exercise: 'type', correct: false },
    // d : raté à froid le 9, réussi le 11 : ni retenu, ni résistant (1 erreur).
    { itemId: d.id, at: at(9), exercise: 'pt2fr', correct: false },
    { itemId: d.id, at: at(11), exercise: 'pt2fr', correct: true },
    // Semaine d'avant (et hors catalogue) : ignorés pour la semaine.
    { itemId: e.id, at: at(4), exercise: 'pt2fr', correct: false },
    { itemId: 'vb:ser:1:0', at: at(9), exercise: 'verbe-ecrit', correct: false },
  ]
  const active = new Set(['2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12'])
  const w = computeWeekly({ logs, cards, byId: catalog.byId, hard: new Set(), activeDay: (k) => active.has(k), monday: new Date(2026, 11, 7) })

  it('bornes et jours actifs', () => {
    expect(w.start).toBe('2026-12-07')
    expect(w.end).toBe('2026-12-13')
    expect(w.days.map((x) => x.active)).toEqual([false, true, true, true, true, true, false])
    expect(w.activeDays).toBe(5)
    expect(weekLabel(w.start, w.end)).toBe('7 – 13 déc.')
  })

  it('compte les nouveaux mots et la réussite de la semaine (mots du catalogue seulement)', () => {
    expect(w.newWords).toBe(2)
    expect(w.prevNewWords).toBe(2)
    expect(w.answers).toBe(11)
    expect(w.success).toBeCloseTo(8 / 11)
    expect(w.prevSuccess).toBeCloseTo(0.5)
  })

  it('retenus : retrouvés à froid sans échec, le plus long écart d’abord', () => {
    expect(w.retained.map((r) => r.id)).toEqual([a.id, b.id])
    expect(w.retained[0].gap).toBe(8)
    expect(w.recalls).toEqual({ ok: 4, n: 7 })
  })

  it('résistent : au moins 2 erreurs et autant que de réussites', () => {
    expect(w.resisting.map((r) => r.id)).toEqual([c.id])
    expect(w.resisting[0]).toMatchObject({ wrong: 2, n: 4 })
  })

  it('un mot difficile raté une fois résiste et n’est pas « retenu »', () => {
    const w2 = computeWeekly({ logs, cards, byId: catalog.byId, hard: new Set([d.id, a.id]), activeDay: () => true, monday: new Date(2026, 11, 7) })
    expect(w2.resisting.map((r) => r.id)).toContain(d.id)
    expect(w2.retained.map((r) => r.id)).not.toContain(a.id)
  })

  it('semaine présentée : le dimanche, celle qui finit ; sinon la précédente', () => {
    expect(weekKey(bilanMonday(new Date(2026, 11, 13, 20)))).toBe('2026-12-07')
    expect(weekKey(bilanMonday(new Date(2026, 11, 14, 9)))).toBe('2026-12-07')
    expect(weekKey(bilanMonday(new Date(2026, 11, 19, 9)))).toBe('2026-12-07')
    expect(weekKey(bilanMonday(new Date(2026, 11, 16), 1))).toBe('2026-11-30')
    expect(bilanOffered(new Date(2026, 11, 13))).toBe(true)
    expect(bilanOffered(new Date(2026, 11, 16))).toBe(true)
    expect(bilanOffered(new Date(2026, 11, 17))).toBe(false)
  })
})

describe('conseil de Sardi', () => {
  const base = {
    start: '', end: '', days: [], activeDays: 6, newWords: 10, answers: 100, success: 0.85, prevSuccess: null, prevNewWords: 0,
    recalls: { ok: 18, n: 20 }, retained: [], resisting: [],
  }
  const res = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `x${i}`, pt: '', fr: '', wrong: 2, n: 3 }))
  it('choisit le conseil le plus utile', () => {
    expect(adviceFor({ ...base, answers: 0 }, [], 10).key).toBe('debut')
    expect(adviceFor({ ...base, activeDays: 2 }, [], 10).key).toBe('regularite')
    expect(adviceFor({ ...base, recalls: { ok: 5, n: 10 } }, [], 10).key).toBe('oubli')
    expect(adviceFor({ ...base, resisting: res(4) }, [], 10).key).toBe('resistent')
    const listen = Array.from({ length: 10 }, (_, i) => ({ exercise: 'listen', correct: i < 5 }))
    expect(adviceFor(base, listen, 10).key).toBe('ecoute')
    expect(adviceFor(base, [], 10).key).toBe('rythme')
    expect(adviceFor(base, [], 20).key).toBe('bravo')
    expect(adviceFor(base, [], 10).text.length).toBeLessThan(110)
  })
})

describe('bilan dans la base', () => {
  it('attend sur l’accueil jusqu’à ce qu’on l’ouvre', async () => {
    useDatabase('bilan-' + Math.random())
    const now = new Date(2026, 11, 14, 9)
    expect(await weeklyWaiting(now)).toBe(false)
    await db.logs.add({ itemId: a.id, at: at(10), exercise: 'pt2fr', correct: true, ms: 1000 })
    expect(await weeklyWaiting(now)).toBe(true)
    expect(await weeklyWaiting(new Date(2026, 11, 17, 9))).toBe(false)
    await markWeeklySeen(now)
    expect(await weeklyWaiting(now)).toBe(false)
    const w = await getWeekly(catalog, 0, now)
    expect(w.answers).toBe(1)
  })
})
