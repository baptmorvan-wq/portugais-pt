import { describe, expect, it } from 'vitest'
import { EAR_IN_LESSON, EAR_RULES, EAR_WORDS, earQuestions, findIn, locate } from '../../src/core/ear'
import { newCardRecord, type CardRecord } from '../../src/core/srs'
import { mulberry32 } from '../../src/core/rng'
import { realCatalog } from './helpers'

const cat = realCatalog()
const learned = (n: number) => {
  const m = new Map<string, CardRecord>()
  for (const it of [...cat.items].sort((a, b) => a.rank - b.rank).slice(0, n))
    m.set(it.id, {
      ...newCardRecord(it.id, new Date()),
      learnedAt: new Date(),
    })
  return m
}

describe('oreille portugaise', () => {
  it('chaque mot a sa règle et figure dans une phrase d’exemple', () => {
    const sents = cat.items.map((i) => i.ex.pt)
    for (const w of EAR_WORDS) {
      expect(EAR_RULES[w.rule], w.pt).toBeTruthy()
      expect(
        sents.some((t) => findIn(t, w.pt)),
        w.pt,
      ).toBe(true)
    }
  })

  it('mot entier seulement : « tem » n’est pas dans « também » ni « Ontem »', () => {
    expect(findIn('Ontem também.', 'tem')).toBeNull()
    expect(locate('Ontem ele tem frio.', 'tem')).toBe(10)
    expect(findIn('Vamos a Lisboa.', 'lisboa')).toBe('Lisboa')
  })

  it('pièges proches : mots du piège choisis à la main, jamais le mot lui-même', () => {
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      for (const q of earQuestions(cat.items, learned(120), EAR_IN_LESSON, mulberry32(seed))) {
        if (q.pair) continue
        const w = EAR_WORDS.find((x) => x.pt === q.answer)!
        for (const c of q.choices) if (c !== q.answer) expect(w.decoys, `${c} pour ${q.answer}`).toContain(c)
      }
    }
    // L'exemple de Baptiste : português contre des mots qui sonnent pareil.
    expect(EAR_WORDS.find((x) => x.pt === 'português')!.decoys).toContain('portuguesa')
  })

  it('débutant (peu de mots appris) : pas d’oreille', () => {
    expect(earQuestions(cat.items, learned(3), EAR_IN_LESSON, mulberry32(1))).toEqual([])
  })

  it('5 questions, 3 choix dont le bon (2 pour la paire d’accent), mots et phrases différents, distracteurs absents de la phrase', () => {
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const qs = earQuestions(cat.items, learned(120), EAR_IN_LESSON, mulberry32(seed))
      expect(qs).toHaveLength(EAR_IN_LESSON)
      expect(new Set(qs.map((q) => q.answer)).size).toBe(qs.length)
      expect(new Set(qs.map((q) => q.text)).size).toBe(qs.length)
      // La dernière est une paire d'accent (deux choix, mot entendu seul).
      expect(qs[qs.length - 1].pair).toBe(true)
      for (const q of qs) {
        const n = q.pair ? 2 : 3
        expect(q.choices).toHaveLength(n)
        expect(new Set(q.choices).size).toBe(n)
        expect(q.choices).toContain(q.answer)
        expect(locate(q.text, q.word)).toBeGreaterThanOrEqual(0)
        for (const c of q.choices) if (c !== q.answer) expect(findIn(q.text, c), `${c} dans ${q.text}`).toBeNull()
      }
      // Les règles varient.
      expect(new Set(qs.map((q) => q.rule)).size).toBeGreaterThanOrEqual(3)
    }
  })
})
