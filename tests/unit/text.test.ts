import { describe, expect, it } from 'vitest'
import { compareSpeech, matchAnswer, normalize, tokenize } from '../../src/core/text'

describe('comparaison des réponses', () => {
  it('accepte la réponse exacte et les synonymes', () => {
    expect(matchAnswer('zangado', ['zangado', 'chateado']).ok).toBe(true)
    expect(matchAnswer('Chateado', ['zangado', 'chateado']).ok).toBe(true)
  })
  it('accepte une réponse sans accents en le signalant', () => {
    const r = matchAnswer('nao tenho a certeza', ['não tenho a certeza'])
    expect(r.ok).toBe(true)
    expect(r.quality).toBe('accents')
  })
  it('tolère une faute de frappe sur un mot long, pas sur un mot court', () => {
    expect(matchAnswer('cansdo', ['cansado']).quality).toBe('typo')
    expect(matchAnswer('por', ['ter']).ok).toBe(false)
  })
  it('refuse une mauvaise réponse', () => {
    expect(matchAnswer('levar', ['trazer']).ok).toBe(false)
  })
  it('normalise la ponctuation et les parenthèses', () => {
    expect(normalize('  Tudo bem? (familier) ')).toBe('tudo bem')
  })
  it('compare une transcription vocale mot par mot', () => {
    const good = compareSpeech(['Não tenho a certeza'], ['não tenho a certeza'])
    expect(good.ok).toBe(true)
    const bad = compareSpeech(['não tenho a cerveja'], ['não tenho a certeza'])
    expect(bad.ok).toBe(false)
    expect(bad.words.find((w) => !w.found)?.word).toBe('certeza')
  })
  it('découpe une phrase en tuiles', () => {
    expect(tokenize('Acho que vai chover.')).toEqual(['Acho', 'que', 'vai', 'chover'])
  })
})
