import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { setVerbs, type VerbData } from '../../src/core/verbs'
import { allUnits, discoverTarget, unitCardIds } from '../../src/core/units'
import { cardIdFor } from '../../src/core/verbDrill'
import { newCardRecord, type CardRecord } from '../../src/core/srs'

// 18/12 : les règles de conjugaison arrivent d'elles-mêmes en fin de leçon, sans passer par l'onglet.
const data: VerbData = JSON.parse(readFileSync('public/data/verbes.json', 'utf-8'))
setVerbs(data)
const PS = 'Passé (pretérito perfeito)'
const days = ['2026-12-14', '2026-12-15']
const m = (id: string, fast: boolean): CardRecord => {
  const r = newCardRecord(id, new Date())
  return { ...r, correct: 2, lastCorrect: true, okDays: days, fast }
}
const map = (...rs: CardRecord[]) => new Map(rs.map((r) => [r.id, r]))

describe('règle à découvrir en fin de leçon', () => {
  it('débutant : la première règle (présent régulier), puis plus rien une fois vue', () => {
    expect(discoverTarget(data, new Map(), new Set())?.id).toBe('p-reg')
    expect(discoverTarget(data, new Map(), new Set(['p-reg']))).toBeNull()
  })
  it('une famille ouverte par une question de leçon sans règle vue passe en premier', () => {
    const fiz = cardIdFor(data.verbs.fazer, PS, 0, data).id
    expect(discoverTarget(data, map(m(fiz, false)), new Set(['p-reg']))?.id).toBe('ps-fiz')
  })
  it('une unité ouverte et déjà maîtrisée n’est pas réexpliquée', () => {
    const reg = unitCardIds(allUnits(data)[0], data).slice(0, 5)
    const cards = map(...reg.map((id) => m(id, true)))
    // p-reg maîtrisée sans règle vue : on passe à la suivante, prête à 80 %.
    expect(discoverTarget(data, cards, new Set())?.id).toBe(allUnits(data)[1].id)
  })
  it('la suivante attend que la précédente soit assez acquise', () => {
    const reg = unitCardIds(allUnits(data)[0], data).slice(0, 5)
    expect(discoverTarget(data, map(...reg.map((id) => m(id, false))), new Set(['p-reg']))).toBeNull()
  })
})
