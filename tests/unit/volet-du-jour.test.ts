import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { listenBlock, LISTEN_IN_LESSON, pickStrand, ROTATION, sprintQuestions, SPRINT_MIN_WORDS, type Strand } from '../../src/core/strand'
import { coverage, type Story } from '../../src/core/stories'
import { mulberry32 } from '../../src/core/rng'
import { newCardRecord, type CardRecord } from '../../src/core/srs'
import { createLesson, peekStep, withExtras } from '../../src/core/session'
import type { Item } from '../../src/core/types'

const stories: Story[] = JSON.parse(readFileSync('public/data/histoires.json', 'utf-8')).stories
const vocab: Item[] = JSON.parse(readFileSync('public/data/vocabulaire.json', 'utf-8')).items

describe('volet du jour : rotation', () => {
  it('tourne dans l’ordre écoute → oreille → sprint → éclair', () => {
    const all = () => true
    expect([0, 1, 2, 3, 4].map((t) => pickStrand(t, all))).toEqual(['ecoute', 'oreille', 'sprint', 'eclair', 'ecoute'])
  })
  it('passe au volet suivant quand celui du tour n’est pas possible', () => {
    const ok = new Set<Strand>(['oreille', 'eclair'])
    expect(pickStrand(0, (s) => ok.has(s))).toBe('oreille')
    expect(pickStrand(2, (s) => ok.has(s))).toBe('eclair')
    expect(pickStrand(0, () => false)).toBeNull()
    expect(ROTATION).toHaveLength(4)
  })
})

describe('volet du jour : écouter une histoire', () => {
  it('rien si aucune histoire n’atteint 95 % de mots connus', () => {
    expect(listenBlock(stories, () => false, mulberry32(1))).toBeNull()
  })
  it('LISTEN_IN_LESSON phrases d’une histoire à ≥ 95 %, le bon sens parmi trois', () => {
    const b = listenBlock(stories, () => true, mulberry32(7))!
    expect(b).not.toBeNull()
    const st = stories.find((s) => s.id === b.storyId)!
    expect(coverage(st, () => true).ratio).toBeGreaterThanOrEqual(0.95)
    expect(b.qs).toHaveLength(LISTEN_IN_LESSON)
    for (const q of b.qs) {
      expect(st.sentences.some((s) => s.pt === q.pt && s.fr === q.fr)).toBe(true)
      expect(q.choices).toContain(q.fr)
      expect(new Set(q.choices).size).toBe(q.choices.length)
      expect(q.pt.split(/\s+/).length).toBeGreaterThanOrEqual(4)
    }
  })
  it('évite l’histoire du jour', () => {
    const b = listenBlock(stories, () => true, mulberry32(3))!
    for (let seed = 0; seed < 20; seed++) expect(listenBlock(stories, () => true, mulberry32(seed), b.storyId)?.storyId).not.toBe(b.storyId)
  })
})

describe('volet du jour : sprint de mots solides', () => {
  const now = new Date('2026-12-17T10:00:00')
  const solid = (it: Item, stability: number, last = true): CardRecord => {
    const c = newCardRecord(it.id, now)
    return { ...c, learnedAt: now, lastCorrect: last, fsrs: { ...c.fsrs, stability } }
  }
  const words = vocab.filter((i) => i.kind !== 'forme').slice(0, 30)

  it('seulement des mots solides, jamais un mot raté la dernière fois', () => {
    const cards = new Map<string, CardRecord>()
    words.slice(0, 10).forEach((it) => cards.set(it.id, solid(it, 30)))
    cards.set(words[10].id, solid(words[10], 2))
    cards.set(words[11].id, solid(words[11], 30, false))
    const qs = sprintQuestions(vocab, cards, mulberry32(5))!
    const allowed = new Set(words.slice(0, 10).map((i) => i.id))
    for (const q of qs) {
      expect(allowed.has(q.id)).toBe(true)
      expect(q.choices).toHaveLength(2)
      expect(q.choices).toContain(q.fr)
    }
  })
  it(`rien sous ${SPRINT_MIN_WORDS} mots solides`, () => {
    const cards = new Map<string, CardRecord>()
    words.slice(0, SPRINT_MIN_WORDS - 1).forEach((it) => cards.set(it.id, solid(it, 30)))
    expect(sprintQuestions(vocab, cards, mulberry32(5))).toBeNull()
  })
})

describe('volet du jour dans la leçon', () => {
  it('le bloc arrive pendant la leçon et ne rallonge pas la part de mots', () => {
    const parts = { due: ['a', 'b', 'c'], practice: ['d', 'e'], resume: [], fresh: ['f', 'g', 'h'] }
    const base = createLesson(parts, new Date('2026-12-17T10:00:00').getTime())
    const b = listenBlock(stories, () => true, mulberry32(2))!
    const s = withExtras(base, [], null, null, { listen: b })
    expect(s.items).toEqual(base.items)
    expect(s.pending).toEqual(base.pending)
    expect(s.extras).toHaveLength(1)
    expect(s.extras![0].kind).toBe('listen')
    // Le bloc passe avant la fin, même si les mots sont finis plus tôt.
    const done = { ...s, items: s.items.map((i) => ({ ...i, done: true })), pending: [], target: 0 }
    expect(peekStep(done)).toEqual({ kind: 'extra', index: 0 })
  })
})
