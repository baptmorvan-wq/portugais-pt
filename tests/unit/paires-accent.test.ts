import { describe, expect, it } from 'vitest'
import { EAR_PAIRS, pairQuestion } from '../../src/core/ear'
import { mulberry32 } from '../../src/core/rng'
import { keywords } from '../../src/ui/Listen'

describe('paires d’accent', () => {
  it('chaque paire : deux mots qui ne diffèrent que par un accent, sens différents', () => {
    expect(EAR_PAIRS.length).toBeGreaterThanOrEqual(10)
    const bare = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    for (const [a, b] of EAR_PAIRS) {
      expect(a.pt).not.toBe(b.pt)
      expect(bare(a.pt)).toBe(bare(b.pt))
      expect(a.fr).not.toBe(b.fr)
      expect(a.heard).not.toBe(b.heard)
    }
  })
  it('question : on entend un des deux, deux choix, le sens des deux dans la réponse', () => {
    for (let seed = 0; seed < 30; seed++) {
      const q = pairQuestion(mulberry32(seed))
      expect(q.pair).toBe(true)
      expect(q.choices).toHaveLength(2)
      expect(q.choices).toContain(q.answer)
      expect(q.text).toBe(q.answer)
      const other = q.choices.find((c) => c !== q.answer)!
      expect(q.rule).toContain(other)
    }
  })
})

describe('écoute : le texte s’efface', () => {
  it('mots-clés : les mots d’au moins 4 lettres, les petits mots en « … »', () => {
    expect(keywords('Espera vinte minutos à porta, com frio.')).toBe('Espera vinte minutos … porta … frio')
  })
})
