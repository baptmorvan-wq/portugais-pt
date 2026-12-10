import { describe, expect, it } from 'vitest'
import { mergePiece, tidy, toPcm16 } from '../../src/platform/liveTranscribe'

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
