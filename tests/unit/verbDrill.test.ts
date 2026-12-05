import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { findVerbs, personMarker, setVerbs, verbData, type VerbData } from '../../src/core/verbs'
import { cardIdFor, diagnose, gradeForSpeed, nextLevel, twistOf, withReplies, openLevels, openTenses, pickDaily, pickDrill, regularGuess, splitClitic, type DrillItem } from '../../src/core/verbDrill'
import { Rating } from '../../src/core/srs'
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

describe('phrases : le temps vient du repère, pas d’une étiquette', () => {
  it('une phrase par personne pour chaque temps travaillé des irréguliers', () => {
    for (const v of Object.values(V).filter((v) => v.kind === 'irrégulier'))
      for (const t of data.practice!) {
        const row = v.phrases?.[t]
        expect(row?.length, `${v.inf} ${t}`).toBe(5)
        row!.forEach((ph, p) => {
          expect(ph.pt).toContain(` ${ph.ans} `)
          expect(splitClitic(ph.ans, p).form).toBe(v.tenses[t][p])
          expect(ph.cue).not.toMatch(/présent|passé|imparfait/i)
        })
      }
  })
  it('pronominaux en enclise, le -s de « nós » tombe', () => {
    expect(V.levantar.phrases![PERF][3].ans).toBe('levantámo-nos')
    expect(splitClitic('levantámo-nos', 3)).toEqual({ form: 'levantámos', clitic: 'nos' })
    expect(V.fazer.phrases![PERF][3].pt).toMatch(/fizemos o jantar\.$/)
  })
  it('pronom oublié : indice sans donner la réponse', () => {
    const it0 = { ...item('levantar', PERF, 0), phrase: V.levantar.phrases![PERF][0] }
    expect(diagnose('levantei-me', it0, V.levantar, data)).toEqual({ ok: true })
    const d = diagnose('levantei', it0, V.levantar, data)
    expect(d.ok).toBe(false)
    if (!d.ok) expect(d.hint).toContain('-me')
  })
  it('juste mais lent = presque', () => {
    expect(gradeForSpeed(2000, 'oral')).toBe(Rating.Good)
    expect(gradeForSpeed(9000, 'oral')).toBe(Rating.Hard)
    expect(gradeForSpeed(3000, 'ecrit')).toBe(Rating.Easy)
    expect(gradeForSpeed(15000, 'ecrit')).toBe(Rating.Hard)
  })
  it('séance du jour : formes dues d’abord, au plus 5, rien qui ne soit pas dû', () => {
    const rng = mulberry32(1)
    const now = new Date('2026-12-05T10:00:00Z')
    const fresh = pickDaily(data, ['fazer', 'falar', 'ir'], new Map(), 5, rng, now)
    expect(fresh).toHaveLength(5)
    // Sans aucune carte, on commence par le présent.
    expect(new Set(fresh.map((i) => i.tense))).toEqual(new Set(['Présent']))
    expect(fresh.every((i) => i.phrase)).toBe(true)
    const due = { ...newCardRecord('vb:fazer:1:0', new Date('2026-12-01')), learnedAt: new Date('2026-12-01') }
    const later = { ...newCardRecord('vb:fazer:0:0', now), fsrs: { ...newCardRecord('x', now).fsrs, due: new Date('2026-12-20') } }
    const cards = new Map([[due.id, due], [later.id, later]])
    const picked = pickDaily(data, ['fazer'], cards, 5, rng, now)
    expect(picked.map((i) => i.cardId)).toContain('vb:fazer:1:0')
    expect(picked.map((i) => i.cardId)).not.toContain('vb:fazer:0:0')
    // Le passé est commencé : de nouvelles formes du passé peuvent venir.
    expect(picked.some((i) => i.tense === PERF && i.cardId !== 'vb:fazer:1:0')).toBe(true)
  })
})

describe('paliers et structures de l’oral', () => {
  const FP = 'Futur proche (ir + infinitif)'
  const EC = 'En cours (estar a + infinitif)'
  const rec = (id: string, correct = 0) => ({ ...newCardRecord(id, new Date()), correct, lastCorrect: true })
  it('vou fazer / estou a fazer, pronom après l’infinitif', () => {
    expect(V.fazer.phrases![FP][3].ans).toBe('vamos fazer')
    expect(V.fazer.phrases![EC][0].ans).toBe('estou a fazer')
    expect(V.levantar.phrases![FP][0].ans).toBe('vou levantar-me')
    expect(V.ir.phrases![FP]).toBeUndefined()
    expect(V.estar.phrases![EC]).toBeUndefined()
    expect(cardIdFor(V.fazer, FP, 2, data).id).toBe('vs:fp:2')
  })
  it('corrigé de structure : personne, « a » oublié, temps simple', () => {
    const it0: DrillItem = { inf: 'fazer', tense: EC, person: 0, answer: 'estou a fazer', cardId: 'vs:ea:0', kind: 'motif' }
    expect(diagnose('estou a fazer', it0, V.fazer, data)).toEqual({ ok: true })
    const a = diagnose('estou fazer', it0, V.fazer, data)
    expect(!a.ok && a.hint).toContain('« a »')
    const b = diagnose('está a fazer', it0, V.fazer, data)
    expect(!b.ok && b.kind).toBe('personne')
    const c = diagnose('faço', it0, V.fazer, data)
    expect(!c.ok && c.kind).toBe('temps')
  })
  it('un palier s’ouvre quand une de ses formes est travaillée', () => {
    expect(openLevels(data, new Map())).toEqual([0])
    expect(openTenses(data, new Map())).toEqual(['Présent'])
    const cards = new Map([['vs:fp:0', rec('vs:fp:0')]])
    expect(openLevels(data, cards)).toEqual([0, 1])
    expect(openTenses(data, cards)).toContain(EC)
  })
  it('le palier suivant est prêt après 8 formes solides', () => {
    const few = new Map(Array.from({ length: 7 }, (_, i) => [`vp:-ar:0:${i}`, rec(`vp:-ar:0:${i}`, 2)] as const))
    expect(nextLevel(data, few)).toEqual({ index: 1, solid: 7, ready: false })
    const many = new Map(Array.from({ length: 8 }, (_, i) => [`vp:-er:0:${i}`, rec(`vp:-er:0:${i}`, 2)] as const))
    expect(nextLevel(data, many)?.ready).toBe(true)
  })
})

describe('paliers 5 et 6, Réponds, Change une chose', () => {
  const SF = 'Subjonctif futur'
  it('impératif « tu » seulement, dans une phrase', () => {
    const row = V.fazer.phrases!['Impératif']
    expect(row[1]!.pt).toBe('Faz o jantar, por favor.')
    expect(row[0]).toBeNull()
    expect(V.levantar.phrases!['Impératif'][1]!.pt).toBe('Levanta-te às sete!')
    const items = pickDrill(data, ['fazer', 'falar'], ['Impératif'], new Map(), 50, mulberry32(3))
    expect(items.length).toBeGreaterThan(0)
    expect(items.every((i) => i.person === 1 && i.phrase)).toBe(true)
  })
  it('se / quando + subjonctif futur, pronom avant le verbe', () => {
    expect(V.fazer.phrases![SF][1]!.pt).toMatch(/^(Se|Quando) fizeres o jantar, avisa-me\.$/)
    const it0: DrillItem = { ...item('levantar', SF, 1), phrase: V.levantar.phrases![SF][1]! }
    expect(it0.phrase!.ans).toBe('te levantares')
    expect(diagnose('te levantares', it0, V.levantar, data)).toEqual({ ok: true })
    const d = diagnose('levantares', it0, V.levantar, data)
    expect(!d.ok && d.hint).toContain('avant le verbe')
  })
  it('Réponds : question à « tu », réponse avec « eu »', () => {
    const ph = V.fazer.phrases![PERF][0]!
    expect(ph.q).toMatch(/fizeste o jantar\?$/)
    expect(ph.a).toMatch(/^Sim, .* fiz o jantar\.$/)
    expect(V.fazer.phrases![PERF][3]!.q).toContain('vocês fizeram')
    const items = withReplies(pickDrill(data, ['fazer'], [PERF], new Map(), 5, mulberry32(9)), mulberry32(2))
    expect(items.filter((i) => i.reply).every((i) => i.phrase?.q)).toBe(true)
  })
  it('Change une chose : même verbe, une seule différence', () => {
    const base = { ...item('fazer', PERF, 0), phrase: V.fazer.phrases![PERF][0]! }
    for (let k = 0; k < 20; k++) {
      const t = twistOf(base, data, ['Présent', PERF], mulberry32(k))!
      expect(t.inf).toBe('fazer')
      expect(t.twist).toMatch(/^Et /)
      expect((t.tense === PERF) !== (t.person === 0)).toBe(true)
    }
  })
})
