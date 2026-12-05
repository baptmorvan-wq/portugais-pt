import { describe, expect, it } from 'vitest'
import { readFileSync } from 'fs'
import type { Item } from '../../src/core/types'
import { buildUnits, nextPathWords, pathView, toLessons } from '../../src/core/units'

const load = (f: string): Item[] => JSON.parse(readFileSync(`public/data/${f}`, 'utf8')).items
const items = [...load('vocabulaire.json'), ...load('conjugaisons.json')]
const units = buildUnits(items)

describe('parcours par unités', () => {
  it('chaque mot est dans une et une seule unité', () => {
    const all = units.flatMap((u) => u.words)
    expect(all.length).toBe(items.length)
    expect(new Set(all).size).toBe(items.length)
  })

  it('des unités à thème, de taille raisonnable, découpées en leçons de 3 à 7 mots', () => {
    expect(units[0].title).toBe('Dire bonjour')
    for (const u of units) {
      expect(u.words.length).toBeLessThanOrEqual(20)
      expect(u.lessons.flat()).toEqual(u.words)
      for (const l of u.lessons) expect(l.length).toBeLessThanOrEqual(7)
    }
    // Les parties d'une même unité se suivent.
    const bases = units.map((u) => u.key.replace(/-\d+$/, ''))
    for (let i = 2; i < bases.length; i++) if (bases[i] === bases[i - 2]) expect(bases[i - 1]).toBe(bases[i])
  })

  it('une forme conjuguée vient après son verbe', () => {
    const order = units.flatMap((u) => u.words)
    for (const it of items) for (const r of it.requires ?? []) expect(order.indexOf(r)).toBeLessThan(order.indexOf(it.id))
  })

  it('le tram avance : leçon faite quand tous ses mots sont appris', () => {
    const known = new Set(units[0].lessons[0])
    const v = pathView(units, (id) => known.has(id))
    expect(v.currentUnit).toBe(0)
    expect(v.currentLesson).toBe(1)
    expect(v.units[0].lessonViews[0].state).toBe('done')
    expect(v.units[0].lessonViews[1].state).toBe('current')
    expect(nextPathWords(units, (id) => known.has(id), 3)).toEqual(units[0].lessons[1].slice(0, 3))
  })

  it('un reste de 1-2 mots rejoint la leçon d’avant', () => {
    expect(toLessons(['a', 'b', 'c', 'd', 'e', 'f', 'g']).map((l) => l.length)).toEqual([7])
    expect(toLessons(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']).map((l) => l.length)).toEqual([5, 3])
  })
})
