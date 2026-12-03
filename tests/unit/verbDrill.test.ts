import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { findVerbs, personMarker, setVerbs, verbData, type VerbData } from '../../src/core/verbs'
import { cardIdFor, diagnose, pickDrill, regularGuess, type DrillItem } from '../../src/core/verbDrill'
import { mulberry32 } from '../../src/core/rng'
import { newCardRecord } from '../../src/core/srs'

const data: VerbData = JSON.parse(readFileSync('public/data/verbes.json', 'utf-8'))
setVerbs(data)
const V = data.verbs
const PERF = 'Passé (pretérito perfeito)'
const item = (inf: string, tense: string, person: number): DrillItem => {
  const { id, kind } = cardIdFor(V[inf], tense, person, data)
  return { inf, tense, person, answer: V[inf].tenses[tense][person], cardId: id, kind }
}

describe('tables générées (pt-PT)', () => {
  it('passé en -ámos, ponts vers les subjonctifs et l’impératif', () => {
    expect(V.ficar.tenses[PERF][3]).toBe('ficámos')
    expect(V.ficar.tenses['Présent'][3]).toBe('ficamos')
    expect(V.fazer.tenses['Subjonctif présent'][0]).toBe('faça')
    expect(V.fazer.tenses['Subjonctif imparfait'][3]).toBe('fizéssemos')
    expect(V.fazer.tenses['Subjonctif futur'][1]).toBe('fizeres')
    expect(V.ver.tenses['Subjonctif futur'][0]).toBe('vir')
    expect(V.ser.tenses['Impératif'][1]).toBe('sê')
    expect(V.fazer.tenses['Impératif'][1]).toBe('faz')
    expect(V.falar.tenses['Impératif']).toEqual(['', 'fala', 'fale', 'falemos', 'falem'])
    expect(V.dar.tenses['Subjonctif présent'][4]).toBe('deem')
    expect(V.sair.tenses['Subjonctif futur']).toEqual(['sair', 'saíres', 'sair', 'sairmos', 'saírem'])
    expect(V.pagar.participle).toBe('pago')
    expect(V.ganhar.participle).toBe('ganho')
  })
  it('ne surligne que ce qui casse la règle ou le pont', () => {
    expect(V.falar.irr).toEqual([])
    // durma se déduit de durmo : seul « durmo » est irrégulier.
    expect(V.dormir.irr).toEqual([['Présent', 0]])
    expect(V.fazer.irr).toContainEqual([PERF, 0])
    expect(V.fazer.irr).not.toContainEqual(['Subjonctif présent', 0])
  })
  it('les phrases restent analysées à l’indicatif quand la forme est ambiguë', () => {
    expect(findVerbs('Ela vai ao cinema.')[0].cells).toEqual([['Présent', 2]])
    expect(findVerbs('Espero que fiques bem.').find((h) => h.verb.inf === 'ficar')?.cells).toEqual([['Subjonctif présent', 1]])
  })
})

describe('marques de personne', () => {
  it('isole -s, -ste, -mos, -m, -ão', () => {
    expect(personMarker('falas', 1)).toEqual(['fala', 's'])
    expect(personMarker('falaste', 1)).toEqual(['fala', 'ste'])
    expect(personMarker('falámos', 3)).toEqual(['falá', 'mos'])
    expect(personMarker('falam', 4)).toEqual(['fala', 'm'])
    expect(personMarker('vão', 4)).toEqual(['v', 'ão'])
    expect(personMarker('falo', 0)).toEqual(['falo', ''])
  })
})

describe('cartes forme / motif', () => {
  it('une case irrégulière est une carte du verbe, une case régulière une carte du groupe', () => {
    expect(item('fazer', PERF, 0).cardId).toBe(`vb:fazer:1:0`)
    expect(item('falar', PERF, 3).kind).toBe('motif')
    expect(item('falar', PERF, 3).cardId).toBe(item('ficar', PERF, 3).cardId)
  })
  it('tire d’abord les cartes dues et nouvelles, sans doublon de carte', () => {
    const cards = new Map()
    const now = new Date('2026-12-03T10:00:00Z')
    const learned = { ...newCardRecord('vp:-ar:0:0', now), learnedAt: now }
    learned.fsrs = { ...learned.fsrs, due: new Date('2027-01-01'), stability: 30 }
    cards.set(learned.id, learned)
    const drill = pickDrill(data, ['falar', 'ficar', 'fazer'], ['Présent'], cards, 50, mulberry32(1), now)
    const ids = drill.map((d) => d.cardId)
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids[ids.length - 1] === 'vp:-ar:0:0' || ids.indexOf('vp:-ar:0:0') >= 0).toBe(true)
    expect(drill.every((d) => d.answer === V[d.inf].tenses[d.tense][d.person])).toBe(true)
    const few = pickDrill(data, ['falar', 'ficar', 'fazer'], ['Présent'], cards, 3, mulberry32(1), now)
    expect(few.map((d) => d.cardId)).not.toContain('vp:-ar:0:0')
  })
})

describe('corrigé qui diagnostique', () => {
  const d = verbData()
  it('accepte la forme avec ou sans pronom', () => {
    expect(diagnose('fizemos', item('fazer', PERF, 3), V.fazer, d).ok).toBe(true)
    expect(diagnose('Nós fizemos', item('fazer', PERF, 3), V.fazer, d).ok).toBe(true)
  })
  it('mauvaise personne, bon temps', () => {
    const r = diagnose('fizeste', item('fazer', PERF, 3), V.fazer, d)
    expect(r).toMatchObject({ ok: false, kind: 'personne' })
    if (!r.ok) expect(r.hint).not.toContain('fizemos')
  })
  it('bonne personne, mauvais temps', () => {
    expect(diagnose('fazia', item('fazer', PERF, 0), V.fazer, d)).toMatchObject({ ok: false, kind: 'temps' })
  })
  it('ficamos au lieu de ficámos : on parle de l’accent du passé', () => {
    const r = diagnose('ficamos', item('ficar', PERF, 3), V.ficar, d)
    expect(r).toMatchObject({ ok: false, kind: 'temps' })
    if (!r.ok) expect(r.hint).toContain('-ámos')
  })
  it('accent seul', () => {
    expect(diagnose('tinhamos', item('ter', 'Imparfait', 3), V.ter, d)).toMatchObject({ ok: false, kind: 'accent' })
  })
  it('règle appliquée à un irrégulier', () => {
    expect(regularGuess('fazer', PERF, 0)).toBe('fazi')
    const r = diagnose('fazi', item('fazer', PERF, 0), V.fazer, d)
    expect(r).toMatchObject({ ok: false, kind: 'regulier' })
    if (!r.ok) expect(r.hint).toContain('prétérit fort')
  })
  it('mauvaise terminaison de personne', () => {
    expect(diagnose('falamo', item('falar', 'Présent', 3), V.falar, d)).toMatchObject({ ok: false, kind: 'personne' })
  })
})
