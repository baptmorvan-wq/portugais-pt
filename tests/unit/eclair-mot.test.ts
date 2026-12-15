import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { glossOf, setGlossary, splitWords } from '../../src/core/gloss'
import { findVerbs, isInfinitive, setVerbs, tenseFreeGloss, verbGloss } from '../../src/core/verbs'
import { flashPool } from '../../src/core/lessonVerbs'

// Écoute éclair : un mot inconnu se comprend en le touchant, sans que la traduction souffle le moment.
describe('écoute éclair : toucher un mot avant de répondre', () => {
  setGlossary(JSON.parse(readFileSync('public/data/glossaire.json', 'utf-8')))
  const vd = JSON.parse(readFileSync('public/data/verbes.json', 'utf-8'))
  setVerbs(vd)
  const pool = flashPool(vd, Object.keys(vd.verbs))

  it('le verbe donne son sens, jamais sa forme conjuguée', () => {
    expect(tenseFreeGloss('fez', 'fazer')).toEqual({ inf: 'fazer', fr: 'faire' })
    expect(tenseFreeGloss('vai', 'falar')?.inf).toBe('ir')
    expect(tenseFreeGloss('estou', 'nadar')?.inf).toBe('estar')
    // Mots ordinaires et infinitifs : traduits normalement.
    expect(tenseFreeGloss('jantar', 'fazer')).toBeNull()
    expect(tenseFreeGloss('nadar', 'nadar')).toBeNull()
    expect(tenseFreeGloss('jogo', 'ver')).toBeNull()
  })

  it('aucune phrase ne laisse un mot trahir le temps, et chaque mot reste compréhensible', () => {
    expect(pool.length).toBeGreaterThan(1000)
    const leaks: string[] = []
    const noCarrier: string[] = []
    const empty = new Set<string>()
    for (const q of pool) {
      let carrier = false
      for (const p of splitWords(q.text)) {
        if (!p.word) continue
        const n = tenseFreeGloss(p.t, q.inf)
        if (n) {
          carrier = true
          if (!n.fr || n.fr === '—') empty.add(n.inf)
          continue
        }
        const shown = glossOf(p.t) ?? (findVerbs(p.t)[0] ? verbGloss(findVerbs(p.t)[0]) : null)
        if (!shown?.trim()) empty.add(p.t)
        const h = findVerbs(p.t, q.inf)[0]
        if (h && h.verb.inf === q.inf && !isInfinitive(h)) leaks.push(`${q.text} (${p.t})`)
      }
      if (!carrier) noCarrier.push(q.text)
    }
    expect(leaks).toEqual([])
    expect(noCarrier).toEqual([])
    expect([...empty]).toEqual([])
  })

  it('un infinitif après « estou a » se lit comme l’infinitif (pas « quand je nagerai »)', () => {
    expect(verbGloss(findVerbs('ensinar')[0])).toMatch(/^enseigner/)
    expect(verbGloss(findVerbs('nadar')[0])).not.toMatch(/quand/)
  })
})
