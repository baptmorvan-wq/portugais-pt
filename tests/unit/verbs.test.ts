import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { findVerbs, setVerbs } from '../../src/core/verbs'

setVerbs(JSON.parse(readFileSync('public/data/verbes.json', 'utf-8')))

describe('conjugaisons', () => {
  it('repère le verbe, le temps et la personne utilisés', () => {
    const [h] = findVerbs('Ela vai ao cinema.')
    expect(h.verb.inf).toBe('ir')
    expect(h.verb.kind).toBe('irrégulier')
    expect(h.cells).toEqual([['Présent', 2]])
  })
  it('gère les pronoms collés et les verbes réguliers', () => {
    const h = findVerbs('Levantei-me cedo e fiquei em casa.')
    expect(h.map((x) => x.verb.inf)).toEqual(['levantar', 'ficar'])
    expect(h[1].verb.kind).toBe('régulier')
    expect(h[1].cells[0][0]).toMatch(/Passé/)
  })
  it('respecte le verbe étudié quand une forme est ambiguë', () => {
    expect(findVerbs('Fui ao Porto.', 'ir').map((x) => x.verb.inf)).toEqual(['ir'])
    expect(findVerbs('Como estás?').map((x) => x.verb.inf)).toEqual(['estar'])
  })
})
