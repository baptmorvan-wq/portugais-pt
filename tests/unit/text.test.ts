import { describe, expect, it } from 'vitest'
import { compareSpeech, matchAnswer, normalize, tokenize } from '../../src/core/text'

describe('comparaison des réponses', () => {
  it('compte « presque » un mot proche du sens, même sans accent ni article', () => {
    const r = matchAnswer('otimo', ['fixe'], ['giro', 'simpático'], ['ótimo', 'giro'])
    expect(r).toMatchObject({ ok: true, quality: 'near', closest: 'fixe', near: 'ótimo' })
    // Un autre mot du cours, s'il est proche du sens, devient « presque » au lieu de faux.
    expect(matchAnswer('giro', ['fixe'], ['giro'], ['giro']).quality).toBe('near')
    expect(matchAnswer('frigo', ['o frigorífico', 'frigorífico'], [], ['o frigo']).quality).toBe('near')
    expect(matchAnswer('excelnte', ['fixe'], [], ['excelente']).quality).toBe('near')
    // Le mot attendu reste prioritaire, et un mot sans rapport reste faux.
    expect(matchAnswer('fixe', ['fixe'], [], ['ótimo']).quality).toBe('exact')
    expect(matchAnswer('casa', ['fixe'], [], ['ótimo']).ok).toBe(false)
  })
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
  it('compte juste les accents oubliés ou en trop sur une phrase (à = a + a)', () => {
    const r = matchAnswer('vamos a praia hoje', ['Vamos à praia hoje'])
    expect(r.ok).toBe(true)
    expect(r.quality).toBe('accents')
    expect(matchAnswer('Vamos à praia hoje', ['vamos a praia hoje']).ok).toBe(true)
  })
  it('tolère tirets, espaces et lettres inversées', () => {
    expect(matchAnswer('lembrar se', ['lembrar-se']).ok).toBe(true)
    expect(matchAnswer('fim-de-semana', ['fim de semana']).ok).toBe(true)
    expect(matchAnswer('porblema', ['problema']).quality).toBe('typo')
  })
  it('tolère plus de petites fautes sur une longue réponse', () => {
    expect(matchAnswer('nao tenho a certesa', ['não tenho a certeza']).ok).toBe(true)
    expect(matchAnswer('nao tnho a certesa', ['não tenho a certeza']).ok).toBe(true)
    expect(matchAnswer('não tenho dinheiro', ['não tenho a certeza']).ok).toBe(false)
  })
  it('un autre mot du cours tapé tel quel reste une erreur', () => {
    expect(matchAnswer('a avó', ['o avô', 'avô'], ['a avó', 'avó']).ok).toBe(false)
    expect(matchAnswer('avo', ['o avô', 'avô'], ['a avó', 'avó']).ok).toBe(true)
    expect(matchAnswer('bonito', ['bonita'], ['bonito']).ok).toBe(false)
    expect(matchAnswer('bonitta', ['bonita'], ['bonito']).ok).toBe(true)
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
  it('accepte une dictée qui coupe ou colle les mots autrement', () => {
    expect(compareSpeech(['guarda chuva'], ['guarda-chuva']).ok).toBe(true)
    expect(compareSpeech(['Lembrar-se.'], ['lembrar-se']).ok).toBe(true)
    expect(compareSpeech(['fim de semana'], ['fim-de-semana']).ok).toBe(true)
    expect(compareSpeech(['guarda roupa'], ['guarda-chuva']).ok).toBe(false)
  })
  it('découpe une phrase en tuiles', () => {
    expect(tokenize('Acho que vai chover.')).toEqual(['Acho', 'que', 'vai', 'chover'])
  })
})
