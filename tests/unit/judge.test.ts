import { describe, expect, it } from 'vitest'
import { parseVerdict } from '../../src/platform/ai'

describe('verdict de Sardi sur une réponse libre', () => {
  it('lit le JSON, même entouré de ```json', () => {
    expect(parseVerdict('```json\n{"ok": true, "corrige": "Não, estava no trabalho.", "remarque": "Très bien."}\n```')).toEqual({
      ok: true,
      fixed: 'Não, estava no trabalho.',
      note: 'Très bien.',
      verbs: [],
    })
  })
  it('refuse une réponse illisible', () => {
    expect(parseVerdict('je ne sais pas')).toBeNull()
    expect(parseVerdict('{"ok": "oui"}')).toBeNull()
  })
})
