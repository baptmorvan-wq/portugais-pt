import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { glossOf, setGlossary, splitWords } from '../../src/core/gloss'

describe('glossaire', () => {
  it('découpe et traduit chaque mot des exemples', () => {
    setGlossary(JSON.parse(readFileSync('public/data/glossaire.json', 'utf-8')))
    const v = JSON.parse(readFileSync('public/data/vocabulaire.json', 'utf-8')).items
    const c = JSON.parse(readFileSync('public/data/conjugaisons.json', 'utf-8')).items
    const d = JSON.parse(readFileSync('public/data/dialogues.json', 'utf-8')).dialogues
    const texts: string[] = [...v, ...c].map((i: { ex: { pt: string } }) => i.ex.pt)
    for (const x of d) for (const t of x.turns) texts.push(t.npc.pt, ...t.options.map((o: { pt: string }) => o.pt))
    const missing = new Set<string>()
    for (const s of texts) for (const p of splitWords(s)) if (p.word && !glossOf(p.t)) missing.add(p.t)
    expect([...missing]).toEqual([])
    expect(glossOf('Põe')).toBe('mets')
    expect(splitWords('Olá, tudo bem?').filter((p) => p.word).map((p) => p.t)).toEqual(['Olá', 'tudo', 'bem'])
  })
})
