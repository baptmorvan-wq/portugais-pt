import { describe, expect, it } from 'vitest'
import { answer, createLearnSession, createReviewSession, markIntroduced, peekStep, NEW_REPS, type SessionState } from '../../src/core/session'

/** Joue une session jusqu'au bout ; `wrongFor` : mots auxquels on répond mal la première fois. */
function play(s: SessionState, wrongFor = new Set<string>()) {
  const log: string[] = []
  const finished: string[] = []
  const missed = new Set<string>()
  for (let guard = 0; guard < 500; guard++) {
    const st = peekStep(s)
    if (st.kind === 'done') return { s, log, finished }
    if (st.kind === 'intro') {
      log.push('intro:' + st.id)
      s = markIntroduced(s, st.id)
    } else if (st.kind === 'reminder') {
      log.push('rappel:' + st.id)
      s = { ...s, items: s.items.map((i) => (i.id === st.id ? { ...i, remind: false } : i)) }
    } else if (st.kind === 'match') {
      log.push('match')
      s = { ...s, step: s.step + 1, lastMatchStep: s.step + 1 }
    } else {
      const wrong = wrongFor.has(st.id) && !missed.has(st.id)
      if (wrong) missed.add(st.id)
      log.push((wrong ? 'ko:' : 'ok:') + st.id)
      const eff = answer(s, st.id, !wrong, 2000)
      s = eff.state
      if (eff.finished) finished.push(eff.finished.id)
    }
  }
  throw new Error('session infinie')
}

describe('moteur de session', () => {
  it('présente chaque nouveau mot avant de l’interroger dessus', () => {
    const ids = ['a', 'b', 'c', 'd', 'e']
    const { log, finished } = play(createLearnSession(ids, 5))
    for (const id of ids) {
      const intro = log.indexOf('intro:' + id)
      const firstQ = log.findIndex((l) => l.endsWith(':' + id) && !l.startsWith('intro'))
      expect(intro).toBeGreaterThanOrEqual(0)
      expect(firstQ).toBeGreaterThan(intro)
    }
    expect(finished.sort()).toEqual(ids)
  })

  it('introduit les mots un par un, entremêlés avec les exercices', () => {
    const { log } = play(createLearnSession(['a', 'b', 'c', 'd', 'e'], 5))
    // Le 2e mot n'est pas présenté immédiatement après le 1er : il y a des exercices entre.
    expect(log[0]).toBe('intro:a')
    expect(log.slice(0, 3).filter((l) => l.startsWith('intro')).length).toBeLessThan(3)
    // Chaque mot est retravaillé plusieurs fois.
    for (const id of ['a', 'b', 'c', 'd', 'e']) expect(log.filter((l) => l === 'ok:' + id).length).toBe(NEW_REPS)
  })

  it('respecte le nombre de mots choisi, sans quota', () => {
    const ids = Array.from({ length: 30 }, (_, i) => 'w' + i)
    expect(play(createLearnSession(ids, 20)).finished.length).toBe(20)
    expect(play(createLearnSession(ids, 5)).finished.length).toBe(5)
  })

  it('un mot raté revient plus souvent et rapidement', () => {
    const { log } = play(createLearnSession(['a', 'b', 'c', 'd'], 4), new Set(['b']))
    const ko = log.indexOf('ko:b')
    const nextB = log.findIndex((l, i) => i > ko && l.endsWith(':b'))
    expect(nextB - ko).toBeLessThanOrEqual(4)
    expect(log.filter((l) => l === 'ok:b').length).toBeGreaterThan(log.filter((l) => l === 'ok:a').length)
  })

  it('une révision réussie du premier coup suffit ; ratée, le mot revient', () => {
    const { log } = play(createReviewSession(['x', 'y', 'z']), new Set(['y']))
    expect(log.filter((l) => l.endsWith(':x')).length).toBe(1)
    expect(log.filter((l) => l.endsWith(':y')).length).toBeGreaterThan(1)
  })

  it('reprend une session interrompue sans perdre les mots découverts', () => {
    let s = createLearnSession(['a', 'b', 'c'], 3)
    s = markIntroduced(s, 'a')
    const saved = JSON.parse(JSON.stringify(s)) as SessionState
    expect(peekStep(saved)).toEqual(peekStep(s))
    // Une session de révision reprend les mots découverts mais non validés, en remontrant la fiche.
    const r = createReviewSession(['z'], ['a'])
    expect(peekStep(r)).toEqual({ kind: 'intro', id: 'a' })
  })
})
