import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { makeAnnotator, splitSentences, type LemmaIndex } from '../../src/core/lemmas'
import type { Story } from '../../src/core/stories'

const ix: LemmaIndex = JSON.parse(readFileSync('public/data/lemmes.json', 'utf-8'))
const stories: Story[] = JSON.parse(readFileSync('public/data/histoires.json', 'utf-8')).stories

describe('lemmes : mêmes règles que les histoires', () => {
  it('annote les 36 histoires comme la construction (hors noms propres)', () => {
    const an = makeAnnotator(ix)
    let total = 0
    const diff: string[] = []
    for (const st of stories)
      for (const s of st.sentences) {
        const got = an.annotate(s.pt)
        expect(got.map(([t]) => t)).toEqual(s.w.map(([t]) => t))
        s.w.forEach(([t, ref], i) => {
          total++
          if (JSON.stringify(ref) !== JSON.stringify(got[i][1])) diff.push(`${t}: ${JSON.stringify(ref)} ≠ ${JSON.stringify(got[i][1])}`)
        })
      }
    // Les noms propres en début de phrase (liste fixe côté construction) peuvent différer.
    expect(diff.length / total, diff.slice(0, 20).join('\n')).toBeLessThan(0.01)
  })
  it('un mot inconnu est nouveau, un verbe conjugué retrouve son verbe', () => {
    const an = makeAnnotator(ix)
    const r = an.annotate('Ontem comprei um xilofone.')
    expect(r.find(([t]) => t === 'xilofone')![1]).toBe(1)
    expect(Array.isArray(r.find(([t]) => t === 'comprei')![1])).toBe(true)
  })
  it('découpe un texte en phrases', () => {
    expect(splitSentences('Olá! Como estás? Eu estou bem.  «Ótimo», disse ela.')).toEqual(['Olá!', 'Como estás?', 'Eu estou bem.', '«Ótimo», disse ela.'])
  })
})
