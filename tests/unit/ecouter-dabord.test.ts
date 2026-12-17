import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { checkDictation, dictationIndex, gistChoices, heardChips } from '../../src/core/storyCycle'
import { mulberry32 } from '../../src/core/rng'
import type { Story } from '../../src/core/stories'

const stories: Story[] = JSON.parse(readFileSync('public/data/histoires.json', 'utf-8')).stories
const key = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

describe('écouter d’abord', () => {
  it('sens global : le titre français parmi trois titres différents', () => {
    for (const st of stories) {
      const c = gistChoices(st, stories, mulberry32(st.order))
      expect(c).toHaveLength(3)
      expect(c).toContain(st.titleFr)
      expect(new Set(c).size).toBe(3)
    }
  })
  it('mots entendus : 4 de l’histoire, 2 pièges absents du texte, pour chaque histoire', () => {
    for (const st of stories) {
      const chips = heardChips(st, stories, mulberry32(st.order))!
      expect(chips).not.toBeNull()
      expect(chips).toHaveLength(6)
      const text = key(st.sentences.map((s) => s.pt).join(' '))
      const words = new Set(text.split(/[^a-z]+/))
      for (const c of chips) expect(words.has(key(c.w))).toBe(c.inStory)
      expect(chips.filter((c) => c.inStory)).toHaveLength(4)
    }
  })
  it('dictée : une phrase courte de chaque histoire', () => {
    for (const st of stories) {
      const n = st.sentences[dictationIndex(st)].pt.split(/\s+/).length
      expect(n).toBeLessThanOrEqual(12)
    }
  })
  it('dictée : ponctuation, majuscules et accent oublié tolérés ; mot faux repéré', () => {
    const t = 'A Inês esqueceu-se do telemóvel no café.'
    expect(checkDictation('a ines esqueceu-se do telemovel no cafe', t).ratio).toBe(1)
    const r = checkDictation('a inês esqueceu do telemóvel no café', t)
    expect(r.words.filter((w) => !w.ok).map((w) => w.t)).toEqual(['esqueceu-se'])
    expect(checkDictation('', t).ratio).toBe(0)
  })
})
