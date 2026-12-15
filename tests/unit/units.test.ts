import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { setVerbs, type VerbData } from '../../src/core/verbs'
import { allUnits, cardAllowed, cardState, cellCardIds, gridGroups, groupFast, groupState, nextUnit, openUnits, readyTraps, unitCardIds, unitOfCard } from '../../src/core/units'
import { cardIdFor, isFast, pickDrill, retestOf } from '../../src/core/verbDrill'
import { phrasesFor } from '../../src/core/verbs'
import { newCardRecord, type CardRecord } from '../../src/core/srs'
import { mulberry32 } from '../../src/core/rng'

const data: VerbData = JSON.parse(readFileSync('public/data/verbes.json', 'utf-8'))
setVerbs(data)
const V = data.verbs
const PS = 'Passé (pretérito perfeito)'
const rec = (id: string, correct = 0, stability = 5): CardRecord => {
  const r = newCardRecord(id, new Date())
  return { ...r, correct, lastCorrect: true, fsrs: { ...r.fsrs, stability } }
}
const map = (...rs: CardRecord[]) => new Map(rs.map((r) => [r.id, r]))

describe('branche Conjugaison : unités', () => {
  it('ordre : présent, futur proche, passé, imparfait ; impératif et subjonctif plus tard', () => {
    const us = allUnits(data)
    expect(us[0].id).toBe('p-reg')
    const order = us.filter((u) => !u.later).map((u) => u.tense)
    expect(order.indexOf('Futur proche (ir + infinitif)')).toBeGreaterThan(order.lastIndexOf('Présent'))
    expect(order.indexOf(PS)).toBeGreaterThan(order.indexOf('Futur proche (ir + infinitif)'))
    expect(order.indexOf('Imparfait')).toBeGreaterThan(order.lastIndexOf(PS))
    expect(us.filter((u) => u.later).map((u) => u.id)).toEqual(['imp', 'sf'])
  })
  it('chaque carte appartient à sa famille : fiz → « Fiz, disse, quis », pus loin de pude', () => {
    expect(unitOfCard(cardIdFor(V.fazer, PS, 0, data).id, data)?.id).toBe('ps-fiz')
    expect(unitOfCard(cardIdFor(V.fazer, 'Présent', 0, data).id, data)?.id).toBe('p-eu')
    expect(unitOfCard(cardIdFor(V.falar, PS, 3, data).id, data)?.id).toBe('ps-reg')
    expect(unitOfCard('vs:fp:2', data)?.id).toBe('fp')
    const ids = allUnits(data).map((u) => u.id)
    expect(ids.indexOf('ps-pus') - ids.indexOf('ps-pude')).toBeGreaterThanOrEqual(1)
    expect(ids.indexOf('ps-vir')).toBeGreaterThan(ids.indexOf('ps-court')) // vi avant vim
  })
  it('une unité s’ouvre quand une de ses cartes existe ; seules ses cartes sont travaillées', () => {
    expect([...openUnits(data, new Map())]).toEqual(['p-reg'])
    const fiz = cardIdFor(V.fazer, PS, 0, data).id
    const open = openUnits(data, map(rec(fiz)))
    expect(open.has('ps-fiz')).toBe(true)
    expect(cardAllowed(cardIdFor(V.pôr, PS, 0, data).id, data, open)).toBe(false)
    const items = pickDrill(data, ['fazer', 'pôr', 'falar'], [PS], new Map(), 50, mulberry32(1), new Date(), (id) => cardAllowed(id, data, open))
    expect(items.length).toBeGreaterThan(0)
    expect(items.every((i) => i.inf !== 'pôr')).toBe(true)
    expect(items.some((i) => i.inf === 'fazer' && i.kind === 'forme')).toBe(true)
  })
  it('prochaine unité : conseillée quand l’unité d’avant est acquise à 60 %', () => {
    expect(nextUnit(data, new Map())?.unit.id).toBe('p-base')
    const reg = unitCardIds(allUnits(data)[0], data).slice(0, 5)
    expect(nextUnit(data, map(...reg.map((id) => rec(id, 1))))?.ready).toBe(false)
    expect(nextUnit(data, map(...reg.map((id) => rec(id, 2))))?.ready).toBe(true)
  })
  it('grille : états d’une case et lignes rangées par familles', () => {
    const ids = cellCardIds(V.fazer, PS, data)
    expect(ids).toHaveLength(5)
    expect(groupState(ids, new Map())).toBe('vide')
    expect(groupState(ids, map(rec(ids[0], 2)))).toBe('ouvert')
    expect(groupState(ids, map(...ids.map((id) => rec(id, 2))))).toBe('acquis')
    expect(groupState(ids, map(...ids.map((id) => rec(id, 3, 30))))).toBe('solide')
    // Case régulière (pedir au passé) : le motif des verbes en -ir.
    expect(cellCardIds(V.pedir, PS, data)[0]).toMatch(/^vp:-ir:/)
    const g = gridGroups(data)
    expect(g[0]).toEqual({ name: 'Ser = ir', verbs: ['ser', 'ir'] })
    const placed = g.flatMap((x) => x.verbs)
    expect(new Set(placed).size).toBe(placed.length)
    for (const v of ['fazer', 'pôr', 'poder', 'sentir', 'ler', 'conduzir']) expect(placed).toContain(v)
  })
})

describe('livraison 2 : reprise dans la séance, formes déjà sues, ratées d’abord', () => {
  it('une forme ratée revient dans une autre phrase, une seule fois', () => {
    const items = pickDrill(data, ['fazer'], [PS], new Map(), 50, mulberry32(4))
    const it0 = items.find((i) => i.phrase && phrasesFor(V.fazer, i.tense, i.person).length > 1)!
    for (let k = 0; k < 10; k++) {
      const r = retestOf(it0, data, mulberry32(k))!
      expect(r.again).toBe(true)
      expect(r.cardId).toBe(it0.cardId)
      expect(r.phrase!.pt).not.toBe(it0.phrase!.pt)
      expect(retestOf(r, data, mulberry32(k))).toBeNull()
    }
  })
  it('« seen » = déjà réussie ; les cartes ratées passent avant les autres révisions', () => {
    const past = new Date(Date.now() - 864e5)
    const due = (id: string, lastCorrect: boolean): CardRecord => {
      const r = rec(id, 1)
      return { ...r, lastCorrect, learnedAt: past, fsrs: { ...r.fsrs, due: past } }
    }
    const ids = [0, 1, 2, 3, 4].map((p) => cardIdFor(V.fazer, PS, p, data).id)
    const cards = map(due(ids[0], true), due(ids[1], true), due(ids[2], false))
    const first = pickDrill(data, ['fazer'], [PS], cards, 1, mulberry32(2))
    expect(first[0].cardId).toBe(ids[2])
    expect(first[0].seen).toBe(true)
    const fresh = pickDrill(data, ['fazer'], [PS], new Map(), 5, mulberry32(2))
    expect(fresh.every((i) => !i.seen)).toBe(true)
  })
})

describe('livraison 3 : maîtrise = juste et rapide sur deux jours, paires pièges', () => {
  const m = (id: string, okDays: string[], fast: boolean, extra: Partial<CardRecord> = {}): CardRecord => ({ ...rec(id, okDays.length), okDays, fast, ...extra })
  it('acquis seulement juste ET rapide, sur deux jours différents', () => {
    expect(cardState(m('x', ['2026-12-14'], true))).toBe('ouvert')
    expect(cardState(m('x', ['2026-12-14', '2026-12-15'], false))).toBe('ouvert')
    expect(cardState(m('x', ['2026-12-14', '2026-12-15'], true))).toBe('acquis')
    expect(cardState(m('x', ['2026-12-14', '2026-12-15'], true, { lastCorrect: false }))).toBe('ouvert')
    const solid = m('x', ['2026-12-14', '2026-12-15'], true)
    expect(cardState({ ...solid, fsrs: { ...solid.fsrs, stability: 30 } })).toBe('solide')
    expect(groupFast(['a', 'b'], map(m('a', ['d'], true)))).toBe(true)
    expect(groupFast(['a', 'b'], map(m('a', ['d'], true), m('b', ['d'], false)))).toBe(false)
    expect(isFast('oral', 2500)).toBe(true)
    expect(isFast('oral', 3500)).toBe(false)
    expect(isFast('ecrit', 4500)).toBe(true)
  })
  it('unité suivante : 80 % acquis, ou 7 jours après l’ouverture', () => {
    const reg = unitCardIds(allUnits(data)[0], data).slice(0, 5)
    const days = ['2026-12-14', '2026-12-15']
    const four = map(...reg.slice(0, 4).map((id) => m(id, days, true)), m(reg[4], days, false))
    expect(nextUnit(data, four)?.ready).toBe(true) // 4/5 = 80 %
    const three = map(...reg.slice(0, 3).map((id) => m(id, days, true)), ...reg.slice(3).map((id) => m(id, days, false)))
    expect(nextUnit(data, three)?.ready).toBe(false)
    const old = new Date(Date.now() - 8 * 864e5)
    const week = map(...reg.map((id) => m(id, ['d'], false, { introducedAt: old })))
    expect(nextUnit(data, week)?.ready).toBe(true)
  })
  it('paires pièges : prêtes quand chaque forme a déjà été réussie seule', () => {
    const pus = cardIdFor(V['pôr'], PS, 0, data).id
    const pude = cardIdFor(V.poder, PS, 0, data).id
    expect(readyTraps(data, map(rec(pus, 1)))).toHaveLength(0)
    const r = readyTraps(data, map(rec(pus, 1), rec(pude, 1)))
    expect(r.map(([a, b]) => `${a[0]}/${b[0]}`)).toContain('pôr/poder')
  })
})
