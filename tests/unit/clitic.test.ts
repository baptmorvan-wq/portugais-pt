import { describe, expect, it } from 'vitest'
import { cliticHint } from '../../src/core/verbs'

describe('tiret entre verbe et pronom', () => {
  it('explique vemo-nos (le -s tombe)', () => {
    expect(cliticHint('vemo-nos')).toBe('Le tiret accroche le pronom « nos » (nous) au verbe vemos (le -s de vemos tombe devant nos).')
  })
  it('explique levanto-me et ignore la ponctuation', () => {
    expect(cliticHint('Levanto-me.')).toBe('Le tiret accroche le pronom « me » (me) au verbe levanto.')
  })
  it('rien pour un mot sans pronom accroché', () => {
    expect(cliticHint('guarda-chuva')).toBeNull()
    expect(cliticHint('casa')).toBeNull()
  })
})
