import { describe, expect, it } from 'vitest'
import { interleaveThemes, nextNewIds, NON_SEMANTIC_THEMES } from '../../src/data/repo'
import { distractorLevel, distractors } from '../../src/core/exercises'
import { mulberry32 } from '../../src/core/rng'
import type { Item } from '../../src/core/types'
import { realCatalog } from './helpers'

const cat = realCatalog()
const mk = (id: string, theme: string, requires?: string[]): Item => ({
  id, fr: id, pt: id, kind: 'nom', rank: 0, level: 'A1', themes: [theme], ex: { pt: id, fr: id }, requires,
})

describe('ordre des nouveaux mots', () => {
  it('évite deux mots du même thème d’affilée quand c’est possible', () => {
    const c = [mk('a1', 'fruits'), mk('a2', 'fruits'), mk('a3', 'fruits'), mk('b1', 'ville'), mk('c1', 'corps')]
    expect(interleaveThemes(c, 5).map((i) => i.id)).toEqual(['a1', 'b1', 'c1', 'a2', 'a3'])
  })
  it('respecte les prérequis', () => {
    const c = [mk('a1', 'x'), mk('a2', 'x', ['b1']), mk('b1', 'y')]
    const out = interleaveThemes(c, 3).map((i) => i.id)
    expect(out.indexOf('b1')).toBeLessThan(out.indexOf('a2'))
  })
  it('sur le vrai catalogue, peu de thèmes répétés d’affilée et les premiers mots restent prioritaires', () => {
    const ids = nextNewIds(new Map(), cat, 20)
    expect(ids).toHaveLength(20)
    const items = ids.map((id) => cat.byId.get(id)!)
    let clashes = 0
    const sem = (it: Item) => it.themes.filter((t) => !NON_SEMANTIC_THEMES.has(t))
    for (let i = 1; i < items.length; i++) if (sem(items[i]).some((t) => sem(items[i - 1]).includes(t))) clashes++
    expect(clashes).toBe(0)
    expect(ids[0]).toBe(cat.items[0].id)
  })
})

describe('difficulté des mauvaises réponses', () => {
  it('dépend de la solidité du mot', () => {
    expect(distractorLevel(true, 0)).toBe('easy')
    expect(distractorLevel(false, 2)).toBe('easy')
    expect(distractorLevel(false, 10)).toBe('normal')
    expect(distractorLevel(false, 40)).toBe('hard')
  })
  it('mot fragile : pas de mot du même thème si on peut l’éviter ; mot solide : au contraire', () => {
    const item = cat.items.find((i) => i.kind === 'nom' && i.themes.includes('nourriture'))!
    const same = (v: string) => cat.items.some((p) => p.pt === v && p.kind === item.kind && p.themes.some((t) => item.themes.includes(t)))
    for (let seed = 1; seed < 20; seed++) {
      expect(distractors(item, cat.items, 'pt', 3, mulberry32(seed), new Set(), 'easy').filter(same)).toHaveLength(0)
      expect(distractors(item, cat.items, 'pt', 3, mulberry32(seed), new Set(), 'hard').filter(same).length).toBe(3)
    }
  })
})

describe('variété des nouveaux mots sur le vrai catalogue', () => {
  it('après les 20 mots de départ : des noms dans chaque lot, au plus une forme conjuguée', () => {
    const ids = nextNewIds(new Map(), cat, 300)
    const later = ids.slice(20, 220).map((id) => cat.byId.get(id)!)
    for (let i = 0; i + 10 <= later.length; i += 10) {
      const lot = later.slice(i, i + 10)
      expect(lot.filter((it) => it.kind === 'nom').length).toBeGreaterThanOrEqual(2)
      expect(lot.filter((it) => it.kind === 'forme').length).toBeLessThanOrEqual(2)
    }
  })
})
