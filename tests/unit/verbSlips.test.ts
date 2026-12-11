import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { setVerbs, type VerbData } from '../../src/core/verbs'
import { resolveSlips, slipCards } from '../../src/core/verbSlips'
import { cardIdFor } from '../../src/core/verbDrill'
import { newCardRecord, type CardRecord } from '../../src/core/srs'
import { parseVerdict } from '../../src/platform/ai'

const data: VerbData = JSON.parse(readFileSync('public/data/verbes.json', 'utf-8'))
setVerbs(data)
const PS = 'Passé (pretérito perfeito)'
const V = data.verbs

describe('verbes mal conjugués à l’oral', () => {
  it('reconnaît le type d’erreur et prend la forme juste dans nos tables', () => {
    const out = resolveSlips(
      [
        { dit: 'fazi', correct: 'fiz', infinitif: 'fazer', temps: PS, personne: 'eu' },
        { dit: 'fazemos', correct: 'fizemos', infinitif: 'fazer', temps: 'passé', personne: 'nós' },
        { dit: 'fizeste', correct: 'fiz', infinitif: 'fazer', temps: PS, personne: 'eu' },
      ],
      data,
    )
    expect(out.map((s) => [s.fixed, s.kind])).toEqual([
      ['fiz', 'forme'],
      ['fizemos', 'temps'],
    ])
    // Deux erreurs sur la même case : une seule compte.
    expect(out).toHaveLength(2)
  })

  it('ignore ce que nos tables ne confirment pas', () => {
    expect(resolveSlips([{ dit: 'xx', infinitif: 'inventar', temps: PS, personne: 'eu' }], data)).toEqual([])
    expect(resolveSlips([{ dit: 'fazi', infinitif: 'fazer', temps: 'Plus-que-parfait', personne: 'eu' }], data)).toEqual([])
    expect(resolveSlips([{ dit: 'fazi', infinitif: 'fazer', temps: PS, personne: 'vós' }], data)).toEqual([])
    expect(resolveSlips('rien', data)).toEqual([])
    // La dictée oublie l'accent (falamos pour falámos) : pas une erreur de conjugaison.
    expect(resolveSlips([{ dit: 'falamos', infinitif: 'falar', temps: PS, personne: 'nós' }], data)).toEqual([])
  })

  it('vou fazer : la carte de la structure', () => {
    const [s] = resolveSlips([{ dit: 'vais fazer', infinitif: 'fazer', temps: 'Futur proche (ir + infinitif)', personne: 'eu' }], data)
    expect(s.fixed).toBe('vou fazer')
    expect(s.kind).toBe('personne')
    expect(cardIdFor(V.fazer, s.tense, s.person, data).id).toBe('vs:fp:0')
  })

  it('paliers : pas de carte pour un temps fermé, toujours pour une carte qui existe', () => {
    const known = new Set(['fazer', 'falar'])
    const slips = resolveSlips(
      [
        { dit: 'fazer', infinitif: 'fazer', temps: 'Subjonctif futur', personne: 'tu' },
        { dit: 'fazi', infinitif: 'fazer', temps: PS, personne: 'eu' },
        { dit: 'fazias', infinitif: 'fazer', temps: 'Imparfait', personne: 'eu' },
        { dit: 'falo', infinitif: 'falar', temps: 'Présent', personne: 'tu' },
        { dit: 'eras', infinitif: 'ser', temps: 'Imparfait', personne: 'eu' },
      ],
      data,
    )
    expect(slips).toHaveLength(5)
    const empty = new Map<string, CardRecord>()
    const ids = slipCards(slips, data, empty, known).map((c) => c.id)
    // Subjonctif futur : palier fermé. ser : pas encore appris comme mot.
    expect(ids).toEqual([cardIdFor(V.fazer, PS, 0, data).id, cardIdFor(V.fazer, 'Imparfait', 0, data).id, cardIdFor(V.falar, 'Présent', 1, data).id])
    // Une carte déjà là compte toujours, même hors des règles.
    const sub = cardIdFor(V.fazer, 'Subjonctif futur', 1, data).id
    const withSub = new Map([[sub, newCardRecord(sub, new Date())]])
    expect(slipCards(slips, data, withSub, known).map((c) => c.id)).toContain(sub)
    // La carte de la question elle-même n'est pas comptée deux fois.
    expect(slipCards(slips, data, empty, known, [cardIdFor(V.fazer, PS, 0, data).id]).map((c) => c.id)).not.toContain(cardIdFor(V.fazer, PS, 0, data).id)
  })

  it('lit les verbes et la nature de la faute dans la réponse de Sardi', () => {
    const v = parseVerdict('{"ok": false, "corrige": "Ontem fiz o jantar.", "remarque": "Au passé : fiz.", "faute": "verbe", "verbes": [{"dit": "fazi", "infinitif": "fazer", "temps": "passé", "personne": "eu"}]}')
    expect(v?.fault).toBe('verbe')
    expect(resolveSlips(v?.verbs, data).map((s) => s.fixed)).toEqual(['fiz'])
    // Réponse juste : aucun verbe compté, même si Sardi en liste un.
    expect(parseVerdict('{"ok": true, "corrige": "", "remarque": "", "verbes": [{"dit": "fui"}]}')?.verbs).toEqual([])
  })
})
