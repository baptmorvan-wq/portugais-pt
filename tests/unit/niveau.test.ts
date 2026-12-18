import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { conjPos, coverage, drawTest, falaWords, levelOf, levelReport, scoreTest, testDue, tenseRatios, vocabPos, wordsFor, type LevelData } from '../../src/core/level'
import { allUnits, unitCardIds } from '../../src/core/units'
import { setVerbs, type VerbData } from '../../src/core/verbs'
import { newCardRecord, type CardRecord } from '../../src/core/srs'
import type { MemoryState } from '../../src/core/memory'
import { mulberry32 } from '../../src/core/rng'

const data: LevelData = JSON.parse(readFileSync('public/data/niveau.json', 'utf-8'))
const verbs: VerbData = JSON.parse(readFileSync('public/data/verbes.json', 'utf-8'))
setVerbs(verbs)
const learned = (id: string, extra: Partial<CardRecord> = {}): CardRecord => ({ ...newCardRecord(id, new Date()), learnedAt: new Date(2026, 11, 1), ...extra })
const mem = (level: MemoryState['level']): MemoryState => ({ level, recalls: 0, longestGap: 0, produced: false })

describe('Mon niveau : échelle', () => {
  it('repères de Milton & Alexiou : 1 650 mots = A2, 2 422 = B1', () => {
    expect(levelOf(vocabPos(1650))).toBe('A2')
    expect(levelOf(vocabPos(1500))).toBe('A1')
    expect(levelOf(vocabPos(2100))).toBe('A2+')
    expect(levelOf(vocabPos(2422))).toBe('B1')
    expect(levelOf(vocabPos(4000))).toBe('B1+')
    expect(wordsFor(vocabPos(2000))).toBeCloseTo(2000, -1)
  })
})

describe('Mon niveau : données', () => {
  it('six tranches de fréquence avec au moins 20 mots chacune, et des faux mots', () => {
    expect(data.bands).toHaveLength(6)
    for (const b of data.bands) expect(b.words.length).toBeGreaterThanOrEqual(20)
    expect(data.pseudo.length).toBeGreaterThanOrEqual(14)
  })
  it('mots-outils ≈ la moitié de ce qu’on entend, tout le catalogue < 80 %', () => {
    expect(data.free).toBeGreaterThan(0.4)
    const all = coverage(data, () => 1, null)
    expect(all).toBeGreaterThan(0.65)
    expect(all).toBeLessThan(0.8)
  })
})

describe('Mon niveau : calcul', () => {
  it('mots vérifiés par Fala : retenu = 1, en cours = ½, formes conjuguées exclues', () => {
    const cards = new Map([
      ['v.fazer', learned('v.fazer')],
      ['b.casa', learned('b.casa')],
      ['a.bom', { ...newCardRecord('a.bom', new Date()), known: true }],
      ['f.ser.pres.sou', learned('f.ser.pres.sou')],
    ])
    const memory = new Map([['v.fazer', mem('long')], ['b.casa', mem('court')]])
    expect(falaWords(cards, memory, (id) => !id.startsWith('f.'))).toBe(Math.round(100 + 1 + 0.5 + 1))
  })
  it('test éclair : les faux mots dits connus corrigent le score', () => {
    const answers = data.bands.flatMap((_, band) => Array.from({ length: 10 }, (_, i) => ({ band, yes: i < 10 - 2 * band })))
    const honest = scoreTest(answers, 0, 14, data)
    const bluff = scoreTest(answers, 7, 14, data)
    expect(honest.rates[0]).toBe(1)
    expect(honest.words).toBe(500 + 400 + 600 + 400 + 200 + 0)
    expect(bluff.words).toBeLessThan(honest.words)
    expect(bluff.falseAlarm).toBe(0.5)
  })
  it('tirage : 9 mots par tranche + 14 faux mots, sans doublon', () => {
    const t = drawTest(data, mulberry32(3))
    expect(t).toHaveLength(9 * 6 + 14)
    expect(new Set(t.map((x) => x.w)).size).toBe(t.length)
    expect(t.filter((x) => x.band < 0)).toHaveLength(14)
  })
  it('conjugaison : tout le présent acquis = palier A2 atteint en conjugaison', () => {
    const cards = new Map<string, CardRecord>()
    for (const u of allUnits(verbs))
      if (['Présent', 'Futur proche (ir + infinitif)', 'En cours (estar a + infinitif)'].includes(u.tense))
        for (const id of unitCardIds(u, verbs)) cards.set(id, { ...newCardRecord(id, new Date()), correct: 3, lastCorrect: true, okDays: ['a', 'b'], fast: true })
    const r = tenseRatios(verbs, cards)
    expect(r.get('Présent')).toBe(1)
    expect(conjPos(r)).toBeCloseTo(1)
  })
  it('le test compte quand il dépasse ce que Fala a vérifié ; à refaire après 6 semaines', () => {
    const test = scoreTest(data.bands.flatMap((_, band) => Array.from({ length: 9 }, () => ({ band, yes: band < 3 }))), 0, 14, data, new Date(2026, 11, 1))
    const r = levelReport({ data, cards: new Map(), memory: new Map(), valid: () => true, verbs, test })
    expect(r.vocab.words).toBe(2000)
    expect(r.vocab.level).toBe('A2')
    expect(r.coverage).toBeGreaterThan(0.85)
    expect(testDue(test, new Date(2026, 11, 20))).toBe(false)
    expect(testDue(test, new Date(2027, 1, 1))).toBe(true)
    expect(testDue(null)).toBe(true)
  })
})
