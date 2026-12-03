import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { tenseInfo } from '../../src/core/tenses'

describe('explication des temps', () => {
  it('couvre chaque temps des tableaux et des exercices', () => {
    const verbs = JSON.parse(readFileSync('public/data/verbes.json', 'utf8'))
    const conj = JSON.parse(readFileSync('public/data/conjugaisons.json', 'utf8'))
    const items = Array.isArray(conj) ? conj : conj.items ?? Object.values(conj)
    const names = new Set<string>([...verbs.tenses, ...items.map((i: { tense?: string }) => i.tense).filter(Boolean)])
    expect(names.size).toBeGreaterThan(5)
    for (const n of names) expect(tenseInfo(n), n).toBeDefined()
  })
})
