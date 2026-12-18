import { describe, expect, it } from 'vitest'
import { looksSpanish, mergePiece, tidy, toPcm16 } from '../../src/platform/liveTranscribe'

describe('dictée en direct', () => {
  it('recolle des morceaux envoyés à la suite', () => {
    let t = ''
    for (const p of ['Comment', ' on dit', ' merci', ' en portugais ?']) t = mergePiece(t, p)
    expect(tidy(t)).toBe('Comment on dit merci en portugais ?')
  })
  it('remplace quand Google renvoie tout depuis le début', () => {
    let t = ''
    for (const p of ['Comment', 'Comment on', 'Comment on dit obrigado']) t = mergePiece(t, p)
    expect(t).toBe('Comment on dit obrigado')
  })
  it('ignore un morceau déjà reçu', () => {
    expect(mergePiece('Olá, tudo bem ?', 'tudo bem ?')).toBe('Olá, tudo bem ?')
  })
  it('ajoute un espace entre deux phrases', () => {
    expect(tidy(mergePiece('Bonjour.', 'Ça veut dire quoi pronto ?'))).toBe('Bonjour. Ça veut dire quoi pronto ?')
  })
  it('passe le son en 16 kHz, 16 bits', () => {
    const input = new Float32Array(48000).fill(0.5)
    const out = toPcm16(input, 48000)
    expect(out.length).toBe(16000)
    expect(out[100]).toBe(Math.round(0.5 * 0x7fff - 0.5))
  })
})

describe('looksSpanish', () => {
  it('repère une phrase écrite en espagnol', () => {
    expect(looksSpanish('Yo quiero comer en casa hoy')).toBe(true)
    expect(looksSpanish('¿Dónde está la estación?')).toBe(true)
    expect(looksSpanish('Estoy muy cansado')).toBe(true)
    expect(looksSpanish('Ella está en el trabajo')).toBe(true)
  })
  it('laisse passer le portugais du Portugal et le français', () => {
    expect(looksSpanish('Eu quero comer em casa hoje')).toBe(false)
    expect(looksSpanish('Estou a trabalhar porque preciso de dinheiro')).toBe(false)
    expect(looksSpanish('Nunca como carne durante a semana')).toBe(false)
    expect(looksSpanish('comment on dit fatigué en portugais')).toBe(false)
    expect(looksSpanish('')).toBe(false)
    expect(looksSpanish('Tu estás bem? Ela está em casa.')).toBe(false)
  })
})
