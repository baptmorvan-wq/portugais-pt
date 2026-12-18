import { afterEach, describe, expect, it, vi } from 'vitest'
import { acceptFix, biasTranscripts, matchesExpected, rankAlternatives, snapToExpected } from '../../src/core/expectedSpeech'
import { refineDictation, transcribeAudio } from '../../src/platform/ai'

function sse(text: string) {
  return new Response(`data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] })}\n\n`, { status: 200 })
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('dictée qui penche vers la réponse attendue', () => {
  it('affiche l’hypothèse de la dictée la plus proche de la réponse attendue', () => {
    const alts = ['O meu país é alto', 'O meu pai é alto']
    expect(rankAlternatives(alts, ['O meu pai é alto'])[0]).toBe('O meu pai é alto')
    expect(rankAlternatives(['No sábado passado fui à praia', 'Na semana passada fui à praia'], ['No sábado passado fui à praia'])[0]).toBe(
      'No sábado passado fui à praia',
    )
  })

  it('garde l’ordre de la dictée quand aucune hypothèse n’est plus proche', () => {
    expect(rankAlternatives(['Eu como pão', 'Eu como pao'], ['Bebo água'])).toEqual(['Eu como pão', 'Eu como pao'])
  })

  it('écrit comme attendu les mots qui se prononcent pareil (accents, ç/ss)', () => {
    expect(snapToExpected('ele esta em casa', ['Ele está em casa.'])).toBe('ele está em casa')
    expect(snapToExpected('Falamos ontem', ['Falámos ontem.'])).toBe('Falámos ontem')
    expect(snapToExpected('a cassa é grande', ['A caça é grande'])).toBe('a caça é grande')
  })

  it('ne transforme jamais une autre forme du verbe ou un autre accord', () => {
    expect(snapToExpected('Eu falo português', ['Eu falei português'])).toBe('Eu falo português')
    expect(snapToExpected('Ela é bonito', ['Ela é bonita'])).toBe('Ela é bonito')
  })

  it('ne choisit pas quand deux mots attendus ont le même son', () => {
    expect(snapToExpected('e', ['Isto é e aquilo'])).toBe('e')
  })

  it('garde aussi les hypothèses d’origine pour la vérification', () => {
    const out = biasTranscripts(['ele esta aqui'], ['Ele está aqui'])
    expect(out).toEqual(['ele está aqui', 'ele esta aqui'])
    expect(matchesExpected(out[0], ['Ele está aqui'])).toBe(true)
  })

  it('refuse une relecture qui réécrit la phrase', () => {
    expect(acceptFix('Na semana passada fui à praia', 'No sábado passado fui à praia')).toBe('No sábado passado fui à praia')
    expect(acceptFix('O meu país é alto', '« O meu pai é alto »')).toBe('O meu pai é alto')
    expect(acceptFix('Eu gosto muito de café', 'Ontem bebi um chá com a minha mãe')).toBeNull()
    expect(acceptFix('Eu gosto de café', 'Eu gosto de café.')).toBeNull()
  })
})

describe('relecture par Sardi', () => {
  const withKey = () => vi.stubGlobal('localStorage', { getItem: () => 'k'.repeat(30), setItem: () => undefined, removeItem: () => undefined })

  it('remplace le mot mal compris par le mot attendu qui sonne pareil', async () => {
    withKey()
    const fetch = vi.fn().mockResolvedValue(sse('No sábado passado fui à praia.'))
    vi.stubGlobal('fetch', fetch)
    const t = await refineDictation('Na semana passada fui à praia.', ['No sábado passado fui à praia.'], 'O que fizeste?')
    expect(t).toBe('No sábado passado fui à praia.')
    const body = JSON.parse(fetch.mock.calls[0][1].body)
    expect(body.contents[0].parts[0].text).toMatch(/sábado passado/)
    expect(body.systemInstruction.parts[0].text).toMatch(/PRONONCENT/)
  })

  it('ne demande rien quand la dictée a déjà la réponse attendue', async () => {
    withKey()
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    expect(await refineDictation('o meu pai é alto', ['O meu pai é alto.'])).toBeNull()
    expect(fetch).not.toHaveBeenCalled()
  })

  it('sans clé : rien', async () => {
    vi.stubGlobal('localStorage', { getItem: () => null })
    expect(await refineDictation('o meu país', ['o meu pai'])).toBeNull()
  })

  it('la transcription de l’enregistrement reçoit la réponse attendue et le texte du direct', async () => {
    const fetch = vi.fn().mockResolvedValue(sse('O meu pai é alto.'))
    vi.stubGlobal('fetch', fetch)
    await transcribeAudio('k'.repeat(30), 'QUJD', 'audio/mp4', 'Phrase à traduire : Mon père est grand.', undefined, ['O meu pai é alto.'], 'O meu país é alto.')
    const sys = JSON.parse(fetch.mock.calls[0][1].body).systemInstruction.parts[0].text
    expect(sys).toMatch(/Réponse attendue.*O meu pai é alto/)
    expect(sys).toMatch(/fautes doivent rester visibles/)
    expect(sys).toMatch(/direct.*O meu país é alto/)
  })
})
