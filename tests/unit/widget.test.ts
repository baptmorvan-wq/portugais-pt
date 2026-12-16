import { describe, expect, it } from 'vitest'
import { quizDistractors, widgetWordIds, WIDGET_MAX } from '../../src/platform/widget'
import type { CardRecord } from '../../src/core/srs'
import { realCatalog } from './helpers'

const catalog = realCatalog()
const ids = catalog.items.filter((i) => !i.verb).slice(0, 30).map((i) => i.id)
const card = (id: string, learnedDay: number | undefined, extra: Partial<CardRecord> = {}): CardRecord =>
  ({ id, introducedAt: new Date(2026, 11, 1), learnedAt: learnedDay ? new Date(2026, 11, learnedDay) : undefined, correct: 0, wrong: 0, ...extra }) as CardRecord

describe('widget des mots difficiles', () => {
  it('prend les mots difficiles d’abord, dans leur ordre, 8 au plus', () => {
    const hard = ids.slice(0, 10)
    expect(widgetWordIds(hard, new Map(), catalog)).toEqual(hard.slice(0, WIDGET_MAX))
  })

  it('complète avec les derniers mots appris, sans mot trop facile, déjà connu ou pas encore appris', () => {
    const cards = new Map<string, CardRecord>([
      [ids[1], card(ids[1], 3)],
      [ids[2], card(ids[2], 9)],
      [ids[3], card(ids[3], 12, { easy: true })],
      [ids[4], card(ids[4], 11, { known: true })],
      [ids[5], card(ids[5], undefined)],
      [ids[6], card(ids[6], 10)],
    ])
    expect(widgetWordIds([ids[0], ids[1]], cards, catalog)).toEqual([ids[0], ids[1], ids[6], ids[2]])
  })

  it('ignore les mots absents du catalogue', () => {
    expect(widgetWordIds(['inconnu', ids[0]], new Map([['autre', card('autre', 5)]]), catalog)).toEqual([ids[0]])
  })
})

describe('widget Quiz', () => {
  it('propose 2 autres mots du même genre, sans la bonne réponse ni ses synonymes', () => {
    for (const it of catalog.items.filter((i) => !i.verb).slice(0, 200)) {
      const wrong = quizDistractors(it, catalog)
      expect(wrong).toHaveLength(2)
      expect(new Set(wrong).size).toBe(2)
      for (const w of wrong) {
        expect(w.toLowerCase()).not.toBe(it.pt.toLowerCase())
        expect((it.alt ?? []).map((a) => a.toLowerCase())).not.toContain(w.toLowerCase())
        expect(catalog.items.find((i) => i.pt === w)?.kind).toBe(it.kind)
      }
    }
  })
})
