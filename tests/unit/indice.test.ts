import { describe, expect, it } from 'vitest'
import { hintPlan, hintText, hintPoints, letterBudget, MAX_HINTS } from '../../src/core/hint'
import { answer, createLesson, markIntroduced, type SessionState } from '../../src/core/session'
import { gradeFromOutcome, Rating } from '../../src/core/srs'
import type { Item } from '../../src/core/types'
import { realCatalog } from './helpers'

const item = (pt: string, kind: Item['kind'] = 'nom', fr = '?'): Item => ({ id: pt, pt, fr, kind, rank: 1, level: 'A1', themes: [], ex: { pt: '', fr: '' } })
const steps = (it: Item, pool: Item[] = []) => hintPlan(it, pool).steps.map(hintText)

describe('indice progressif : pensé pour chaque mot', () => {
  it('jamais le mot entier : au plus un tiers des lettres, et 3 indices maximum, sur tout le catalogue', () => {
    const cat = realCatalog()
    const vocab = cat.items.filter((i) => !i.verb)
    for (const it of vocab) {
      const p = hintPlan(it, vocab)
      expect(p.max).toBeLessThanOrEqual(MAX_HINTS)
      const last = p.steps[p.max - 1]
      if (!last) continue
      const letters = last.filter((c) => c.letter)
      const shown = letters.filter((c) => c.shown).length
      expect(shown).toBeLessThanOrEqual(letterBudget(letters.length))
      expect(shown).toBeLessThan(letters.length)
    }
  })

  it('un mot : les lettres du début, une à une', () => {
    expect(steps(item('preocupado', 'adjectif'))).toEqual(['p_________', 'pr________', 'pre_______'])
  })

  it('l’article et le « -se » sont donnés dès le 1er indice, sans compter comme une lettre', () => {
    expect(steps(item('o domingo'))[0]).toBe('o d______')
    expect(steps(item('lembrar-se', 'verbe'))[0]).toBe('l______-se')
  })

  it('mots de 1 ou 2 lettres : pas d’indice (ce serait le mot), seulement « Je ne sais pas »', () => {
    expect(hintPlan(item('já', 'mot')).max).toBe(0)
    expect(hintPlan(item('ir', 'verbe')).max).toBe(0)
    expect(hintPlan(item('ser', 'verbe')).max).toBe(1)
  })

  it('expression : l’initiale du 1er mot (on voit le nombre de mots), puis celles des autres', () => {
    expect(steps(item('acho que sim', 'expression'))).toEqual(['a___ ___ ___', 'a___ q__ s__'])
  })

  it('mot proche du français : la fin, là où il diffère ; verbe : le groupe -ar / -er / -ir', () => {
    expect(steps(item('importante', 'adjectif', 'Important'))[0]).toBe('_________e')
    expect(steps(item('preferir', 'verbe', 'Préférer'))).toEqual(['______ir'])
  })

  it('jumeaux : la lettre qui les distingue n’est jamais dévoilée', () => {
    const avo = item('o avô', 'nom', 'Grand-père')
    const ava = item('a avó', 'nom', 'Grand-mère')
    expect(steps(avo, [avo, ava])).toEqual(['o a__'])
    const bom = item('bom', 'adjectif', 'Bon')
    expect(steps(bom, [bom, item('bem', 'mot', 'Bien')])).toEqual(['b__'])
  })
})

describe('mot trouvé avec un indice : pas su', () => {
  const start = (): SessionState => markIntroduced(createLesson({ due: [], practice: [], resume: [], fresh: ['n1'] }, Date.now()), 'n1')

  it('un indice : compte pour la progression, mais le mot revient et n’est pas un vrai rappel', () => {
    const s = start()
    const before = s.items[0].needed
    const eff = answer(s, 'n1', true, 13000, 'type', 1)
    const u = eff.state.items[0]
    expect(u.correct).toBe(1)
    expect(u.needed).toBe(before)
    expect(u.hinted).toBe(true)
    expect(u.recalled).toBeFalsy()
  })

  it('deux indices ou plus : compte comme raté', () => {
    const eff = answer(start(), 'n1', true, 13000, 'type', 2)
    expect(eff.state.items[0].errors).toBe(1)
    expect(eff.state.items[0].correct).toBe(0)
  })

  it('note FSRS : jamais mieux que « Difficile » ; moins de pastéis', () => {
    expect(gradeFromOutcome(true, { firstCorrect: true, errors: 0, ms: 2000, recall: true, hinted: true })).toBe(Rating.Hard)
    expect(gradeFromOutcome(false, { firstCorrect: true, errors: 0, ms: 2000, recall: true, hinted: true })).toBe(Rating.Hard)
    expect([hintPoints(0), hintPoints(1), hintPoints(2)]).toEqual([10, 5, 2])
  })
})
