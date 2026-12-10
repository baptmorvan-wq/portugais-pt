import { describe, expect, it } from 'vitest'
import { answer, createLesson, markIntroduced, peekStep, NEW_REPS, type SessionState } from '../../src/core/session'
import { chooseType } from '../../src/core/exercises'
import { areTwins, twinItems } from '../../src/core/twins'
import { interleaveThemes } from '../../src/data/repo'
import { mulberry32 } from '../../src/core/rng'
import type { Item } from '../../src/core/types'

const caps = { audio: true, speech: true, typing: true, voice: true }
const item = (id: string, pt: string, fr = id): Item => ({ id, pt, fr, kind: 'nom', rank: 1, level: 'A1', themes: [], ex: { pt: pt + ' bom.', fr: '' } })

describe('nouveaux mots : apprendre plutôt que reconnaître', () => {
  const lesson = (): SessionState => createLesson({ due: ['r1', 'r2', 'r3'], practice: [], resume: [], fresh: ['n1', 'n2'] }, new Date('2026-12-10T10:00:00').getTime())

  it('le premier exercice d’un nouveau mot vient après un autre mot, et jamais deux fiches d’affilée', () => {
    let s = lesson()
    // Les révisions d'abord, jusqu'à ce que la leçon présente un nouveau mot.
    for (let k = 0; k < 10 && peekStep(s).kind !== 'intro'; k++) {
      const st = peekStep(s)
      if (st.kind === 'exercise') s = answer(s, st.id, true, 1500, 'say').state
    }
    const intro = peekStep(s)
    expect(intro.kind).toBe('intro')
    const id = (intro as { id: string }).id
    s = markIntroduced(s, id)
    const next = peekStep(s)
    expect(next.kind).toBe('exercise')
    expect((next as { id: string }).id).not.toBe(id)
    s = answer(s, (next as { id: string }).id, true, 1500, 'say').state
    expect(peekStep(s)).toEqual({ kind: 'exercise', id })
  })

  it('un nouveau mot n’est validé qu’après un vrai rappel (dit ou écrit)', () => {
    let s = createLesson({ due: [], practice: [], resume: [], fresh: ['n1'] }, Date.now())
    s = markIntroduced(s, 'n1')
    for (const t of ['pt2fr', 'fr2pt', 'listen']) {
      const eff = answer(s, 'n1', true, 1500, t)
      expect(eff.finished).toBeUndefined()
      s = eff.state
    }
    const si = s.items.find((i) => i.id === 'n1')!
    expect(si.needed).toBe(1)
    // L'exercice suivant est un rappel.
    expect(['say', 'type', 'image']).toContain(chooseType(item('n1', 'chávena'), si, 0, caps, mulberry32(1)))
    const done = answer(s, 'n1', true, 1500, 'say')
    expect(done.finished?.recalled).toBe(true)
  })

  it('parcours normal : 3 réussites, la dernière en rappel', () => {
    let s = createLesson({ due: [], practice: [], resume: [], fresh: ['n1'] }, Date.now())
    s = markIntroduced(s, 'n1')
    const rng = mulberry32(7)
    const types: string[] = []
    for (let k = 0; k < NEW_REPS; k++) {
      const si = s.items.find((i) => i.id === 'n1')!
      const t = chooseType(item('n1', 'chávena'), si, 0, caps, rng)
      types.push(t)
      const eff = answer(s, 'n1', true, 1500, t)
      s = eff.state
      if (k === NEW_REPS - 1) expect(eff.finished).toBeDefined()
    }
    expect(types[0]).toBe('pt2fr')
    expect(['say', 'type', 'image']).toContain(types[NEW_REPS - 1])
  })

  it('sans voix ni clavier, le mot finit quand même par être validé', () => {
    let s = createLesson({ due: [], practice: [], resume: [], fresh: ['n1'] }, Date.now())
    s = markIntroduced(s, 'n1')
    let finished = false
    for (let k = 0; k < 8 && !finished; k++) {
      const eff = answer(s, 'n1', true, 1500, 'fr2pt')
      s = eff.state
      finished = !!eff.finished
    }
    expect(finished).toBe(true)
  })
})

describe('mots jumeaux', () => {
  it('repère les mots presque identiques', () => {
    for (const [a, b] of [['pão', 'pau'], ['avó', 'avô'], ['a mãe', 'a mão'], ['bom', 'bem'], ['pôr', 'por']]) expect(areTwins(a, b)).toBe(true)
    for (const [a, b] of [['casa', 'carro'], ['sim', 'não'], ['cedo', 'tarde'], ['é', 'e']]) expect(areTwins(a, b)).toBe(false)
  })

  it('ne présente pas deux jumeaux dans le même lot, ni le jumeau d’un mot tout juste appris', () => {
    const c = [item('a', 'pão'), item('b', 'pau'), item('c', 'casa'), item('d', 'livro')]
    expect(interleaveThemes(c, 3).map((i) => i.id)).toEqual(['a', 'c', 'd'])
    expect(interleaveThemes(c, 3, () => false, [item('x', 'avó'), item('y', 'o pau')]).map((i) => i.id)).toEqual(['c', 'd', 'a'])
    // Deux formes du même mot restent ensemble.
    expect(twinItems(item('z1', 'zangado', 'En colère (masculin)'), item('z2', 'zangada', 'En colère (féminin)'))).toBe(false)
    expect(twinItems(item('a1', 'o avô', 'Grand-père'), item('a2', 'a avó', 'Grand-mère'))).toBe(true)
  })
})
