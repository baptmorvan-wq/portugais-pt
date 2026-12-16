import { describe, expect, it } from 'vitest'
import { fragileMaxGap, isFragile } from '../../src/core/difficult'
import { DEFAULT_NOTIF, lastChanceLeft, planNotifications, plainTip, type PlanInput } from '../../src/core/notifications'

const words = [
  { id: 'pronto', pt: 'pronto', fr: 'prêt', tip: 'Le **pronto** est prêt.' },
  { id: 'cedo', pt: 'cedo', fr: 'tôt' },
  { id: 'logo', pt: 'logo', fr: 'tout de suite' },
]

const base = (over: Partial<PlanInput> = {}): PlanInput => ({
  now: new Date(2026, 11, 16, 9, 0),
  lessonDone: false,
  streak: 4,
  due: 12,
  words,
  prefs: DEFAULT_NOTIF,
  ...over,
})

describe('notifications', () => {
  it('leçon pas faite : rappel du soir et dernière chance à 22 h avec la série', () => {
    const plan = planNotifications(base())
    const today = plan.filter((n) => n.at.getDate() === 16)
    const lesson = today.find((n) => n.kind === 'lesson')!
    expect(lesson.at.getHours()).toBe(19)
    expect(lesson.body).toContain('12 mots à revoir')
    const last = today.find((n) => n.kind === 'last')!
    expect(last.at.getHours()).toBe(22)
    expect(last.body).toContain('série de 4 jours')
    expect(last.image).toBe('sardi-fachee')
  })

  it('leçon faite : rien ce soir, mais la série est en jeu demain', () => {
    const plan = planNotifications(base({ lessonDone: true }))
    expect(plan.filter((n) => n.at.getDate() === 16 && n.kind !== 'word')).toEqual([])
    const tomorrow = plan.filter((n) => n.at.getDate() === 17 && n.kind !== 'word')
    expect(tomorrow.map((n) => n.kind)).toEqual(['lesson', 'last'])
  })

  it('pas de leçon : demain la série est perdue, Sardi relance puis se tait', () => {
    const plan = planNotifications(base())
    expect(plan.filter((n) => n.at.getDate() === 17 && n.kind !== 'word').map((n) => n.kind)).toEqual(['comeback'])
    const comebacks = plan.filter((n) => n.kind === 'comeback')
    expect(comebacks.length).toBeLessThanOrEqual(6)
    expect(plan.some((n) => n.kind === 'last' && n.at.getDate() !== 16)).toBe(false)
  })

  it('mots difficiles : 2 par jour, un mot différent à chaque fois, astuce sans gras', () => {
    const plan = planNotifications(base()).filter((n) => n.kind === 'word')
    expect(plan).toHaveLength(14)
    expect(plan[0].title).not.toBe(plan[1].title)
    const p = plan.find((n) => n.title === 'pronto')!
    expect(p.body).toBe('prêt\nLe pronto est prêt.')
    expect(p.url).toBe('fala://mots-difficiles?mot=pronto')
  })

  it('les créneaux passés ne sont pas programmés, et les identifiants sont uniques', () => {
    const plan = planNotifications(base({ now: new Date(2026, 11, 16, 20, 0) }))
    expect(plan.every((n) => n.at.getTime() > new Date(2026, 11, 16, 20, 0).getTime())).toBe(true)
    expect(new Set(plan.map((n) => n.id)).size).toBe(plan.length)
    expect(plan.length).toBeLessThan(64)
  })

  it('la liste des mots tourne : rouvrir l’app ne remontre pas les mêmes', () => {
    const a = planNotifications(base()).filter((n) => n.kind === 'word')
    const b = planNotifications(base({ now: new Date(2026, 11, 16, 11, 0) })).filter((n) => n.kind === 'word')
    expect(b.map((n) => n.title)).toEqual(a.map((n) => n.title))
  })

  it('réglages : rien du tout si tout est coupé', () => {
    expect(planNotifications(base({ prefs: { lesson: false, lessonAt: 19 * 60, wordsPerDay: 0, lastChance: false } }))).toEqual([])
  })

  it('bannière du soir à partir de 22 h si la leçon n’est pas faite', () => {
    expect(lastChanceLeft(new Date(2026, 11, 16, 21, 59), false)).toBeNull()
    expect(lastChanceLeft(new Date(2026, 11, 16, 22, 30), false)).toBe(90 * 60000)
    expect(lastChanceLeft(new Date(2026, 11, 16, 23, 0), true)).toBeNull()
    expect(plainTip('**a** b')).toBe('a b')
  })
})

describe('mots qui s’oublient souvent', () => {
  const now = new Date(2026, 11, 16)
  const base = { hard: false, rate: 1, count: 10, streak: 3, days: 0 }
  it('fragile : oublié 3 fois, ou sorti des difficiles il y a moins de 60 jours', () => {
    expect(isFragile(base, 3, now)).toBe(true)
    expect(isFragile(base, 1, now)).toBe(false)
    expect(isFragile({ ...base, clearedAt: new Date(2026, 11, 1) }, 0, now)).toBe(true)
    expect(isFragile({ ...base, clearedAt: new Date(2026, 8, 1) }, 0, now)).toBe(false)
    expect(isFragile({ ...base, hard: true }, 5, now)).toBe(false)
  })
  it('l’écart au plus double : 2, 4, 8… 21 jours au plus', () => {
    expect(fragileMaxGap(0.5)).toBe(2)
    expect(fragileMaxGap(2)).toBe(4)
    expect(fragileMaxGap(4)).toBe(8)
    expect(fragileMaxGap(30)).toBe(21)
  })
})
