import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { glossOf, setGlossary, splitWords } from '../../src/core/gloss'
import { coverage, pickStory, storyOfDay, STORY_MIN_COVERAGE, type Story } from '../../src/core/stories'

const stories: Story[] = JSON.parse(readFileSync('public/data/histoires.json', 'utf-8')).stories
const items: { id: string; rank: number }[] = [
  ...JSON.parse(readFileSync('public/data/vocabulaire.json', 'utf-8')).items,
  ...JSON.parse(readFileSync('public/data/conjugaisons.json', 'utf-8')).items,
].sort((a, b) => a.rank - b.rank)
/** Les n premiers mots du catalogue, dans l'ordre d'apprentissage. */
const firstN = (n: number) => {
  const s = new Set(items.slice(0, n).map((i) => i.id))
  return (id: string) => s.has(id)
}

describe('histoires du jour', () => {
  it('chaque mot des histoires est découpé comme dans l’app et se traduit au toucher', async () => {
    const { findVerbs, setVerbs, verbGloss } = await import('../../src/core/verbs')
    setGlossary(JSON.parse(readFileSync('public/data/glossaire.json', 'utf-8')))
    setVerbs(JSON.parse(readFileSync('public/data/verbes.json', 'utf-8')))
    const tr = (w: string) => glossOf(w) ?? (findVerbs(w)[0] ? verbGloss(findVerbs(w)[0]) : null)
    const missing = new Set<string>()
    expect(stories.length).toBeGreaterThanOrEqual(30)
    for (const st of stories)
      for (const s of st.sentences) {
        const words = splitWords(s.pt).filter((p) => p.word).map((p) => p.t)
        // Les mots « pas encore appris » sont soulignés d'après leur rang dans la phrase.
        expect(words).toEqual(s.w.map(([t]) => t))
        for (const w of words) if (!tr(w)?.trim()) missing.add(w)
        expect(s.fr.length).toBeGreaterThan(0)
      }
    expect([...missing]).toEqual([])
  })

  it('peu de mots hors du catalogue : chaque histoire devient lisible à 90 %', () => {
    const all = () => true
    for (const st of stories) expect(coverage(st, all).ratio, st.id).toBeGreaterThanOrEqual(STORY_MIN_COVERAGE)
  })

  it('des histoires pour tous les niveaux, dès 200 mots appris', () => {
    const readable = (n: number) => stories.filter((s) => coverage(s, firstN(n)).ratio >= STORY_MIN_COVERAGE).length
    expect(readable(150)).toBe(1)
    expect(readable(220)).toBeGreaterThanOrEqual(5)
    expect(readable(350)).toBeGreaterThanOrEqual(12)
    expect(readable(items.length)).toBe(stories.length)
  })

  it('propose l’histoire la plus facile pas encore lue, et la garde toute la journée', () => {
    const known = firstN(220)
    const first = pickStory(stories, known, new Set())!
    expect(first).not.toBeNull()
    const cov = coverage(first, known).ratio
    for (const s of stories) expect(coverage(s, known).ratio).toBeLessThanOrEqual(cov + 1e-9)
    const second = pickStory(stories, known, new Set([first.id]))!
    expect(second.id).not.toBe(first.id)
    // Même jour : la même histoire, même lue et même avec plus de mots appris.
    expect(storyOfDay(stories, firstN(400), new Set([first.id]), '2026-12-17', { day: '2026-12-17', id: first.id })!.id).toBe(first.id)
    // Lendemain : une nouvelle.
    expect(storyOfDay(stories, known, new Set([first.id]), '2026-12-18', { day: '2026-12-17', id: first.id })!.id).toBe(second.id)
    // Trop peu de mots appris : rien.
    expect(pickStory(stories, firstN(20), new Set())).toBeNull()
  })

  it('compte les mots pas encore appris sans doublon', () => {
    const st = stories.find((s) => s.id === 'h31')!
    const c = coverage(st, () => false)
    expect(c.unknown).toContain('talho')
    expect(new Set(c.unknown).size).toBe(c.unknown.length)
    expect(c.ratio).toBeLessThan(0.7)
  })
})
