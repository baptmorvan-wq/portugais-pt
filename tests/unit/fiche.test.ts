import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { setVerbs, type VerbData } from '../../src/core/verbs'
import { allUnits } from '../../src/core/units'
import { listFiche, markedParts, markPerson, parseFicheJSON, plain, unitFiche, verbFiche, FICHE_LIMITS } from '../../src/core/fiche'

const data: VerbData = JSON.parse(readFileSync('public/data/verbes.json', 'utf-8'))
setVerbs(data)
const PS = 'Passé (pretérito perfeito)'

describe('fiches de révision', () => {
  it('lit la fiche de Sardi : tableau, exemple, piège', () => {
    const raw = JSON.stringify({
      titre: 'Vir au passé',
      sous_titre: 'Pretérito perfeito',
      tableau: [
        { l: 'eu', pt: 'v[im]' },
        { l: 'tu', pt: 'vi[este]' },
      ],
      exemples: [{ pt: 'Eu vim a pé.', fr: 'Je suis venu à pied.' }],
      piege: 'veio ≠ viu',
    })
    const f = parseFicheJSON('```json\n' + raw + '\n```')!
    expect(f.title).toBe('Vir au passé')
    expect(f.kicker).toBe('Fiche de Sardi')
    expect(f.blocks.map((b) => b.t)).toEqual(['conj', 'ex', 'trap'])
    const conj = f.blocks[0] as Extract<(typeof f.blocks)[number], { t: 'conj' }>
    expect(conj.persons).toEqual(['eu', 'tu'])
    expect(markedParts(conj.forms[0][1])).toEqual([
      ['vi', false],
      ['este', true],
    ])
  })
  it('refuse une réponse illisible ou vide, plafonne les longueurs, retire les emojis', () => {
    expect(parseFicheJSON('pas du json')).toBeNull()
    expect(parseFicheJSON('{"titre": "Rien"}')).toBeNull()
    expect(parseFicheJSON('{"regle": "sans titre"}')).toBeNull()
    const f = parseFicheJSON(JSON.stringify({ titre: 'Un titre beaucoup beaucoup trop long pour une fiche 🎉', liste: Array.from({ length: 30 }, (_, i) => ({ l: `v${i}`, pt: 'x' })) }))!
    expect(f.title.length).toBeLessThanOrEqual(FICHE_LIMITS.title)
    expect(f.title).not.toMatch(/\p{Extended_Pictographic}/u)
    const g = f.blocks[0] as { t: 'grid'; cells: unknown[] }
    expect(g.cells).toHaveLength(FICHE_LIMITS.cells)
    // Crochet ouvert coupé : on retire les crochets.
    const h = parseFicheJSON(JSON.stringify({ titre: 'T', tableau: [{ l: 'eu', pt: 'v[im' }] }))!
    expect((h.blocks[0] as { forms: string[][] }).forms[0][0]).toBe('vim')
  })
  it('marque de personne en couleur', () => {
    expect(markPerson('falaste', 1)).toBe('fala[ste]')
    expect(markPerson('falamos', 3)).toBe('fala[mos]')
    expect(markPerson('falo', 0)).toBe('falo')
    expect(plain('fala[ste]')).toBe('falaste')
  })
  it('fiche d’un verbe : trois temps, irrégularités repérées', () => {
    const f = verbFiche(data.verbs['fazer'], data)
    const conj = f.blocks[0] as { t: 'conj'; heads: string[]; forms: string[][]; irr: boolean[][] }
    expect(f.title).toBe('fazer')
    expect(conj.heads).toEqual(['présent', 'passé', 'imparfait'])
    expect(plain(conj.forms[1][0])).toBe('fiz')
    expect(conj.irr[1][0]).toBe(true)
  })
  it('fiche d’une règle et d’une liste de verbes (irréguliers d’abord)', () => {
    const u = allUnits(data).find((x) => x.tense === PS && x.verbs.includes('fazer'))!
    const f = unitFiche(u, data)
    expect(f.blocks[0]).toEqual({ t: 'note', text: expect.any(String) })
    const l = listFiche(PS, ['falar', 'fazer', 'ter', 'inexistant'], data)!
    const cells = (l.blocks[0] as { cells: { l: string; pt: string }[] }).cells
    expect(cells.map((c) => c.l)).toEqual(['fazer', 'ter', 'falar'])
    expect(cells[0].pt).toBe('fiz · fez')
    expect(l.title).toBe('3 verbes')
    expect(listFiche(PS, [], data)).toBeNull()
  })
})
