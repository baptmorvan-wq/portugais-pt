import { afterEach, describe, expect, it, vi } from 'vitest'
import { audioMimeVariants, transcribeAudio } from '../../src/platform/ai'

function sse(text: string) {
  return new Response(`data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] })}\n\n`, { status: 200 })
}

afterEach(() => vi.unstubAllGlobals())

describe('dictée au robot', () => {
  it('déclare un type audio accepté par Google selon le téléphone', () => {
    expect(audioMimeVariants('audio/mp4')[0]).toBe('audio/mp4')
    expect(audioMimeVariants('audio/mp4')).toContain('audio/aac')
    expect(audioMimeVariants('audio/webm;codecs=opus')[0]).toBe('audio/webm')
  })

  it('envoie l’audio à Gemini et renvoie la transcription', async () => {
    const fetch = vi.fn().mockResolvedValue(sse('Comment on dit « je suis fatigué » ? Estou cansado ?'))
    vi.stubGlobal('fetch', fetch)
    const t = await transcribeAudio('k'.repeat(30), 'QUJD', 'audio/mp4', 'Mot : cansado')
    expect(t).toBe('Comment on dit « je suis fatigué » ? Estou cansado ?')
    const body = JSON.parse(fetch.mock.calls[0][1].body)
    expect(body.contents[0].parts[0].inlineData).toEqual({ mimeType: 'audio/mp4', data: 'QUJD' })
    expect(body.systemInstruction.parts[0].text).toMatch(/mélange/)
    expect(body.systemInstruction.parts[0].text).toMatch(/cansado/)
  })

  it('essaie un autre type audio si Google refuse le premier', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: { message: 'Unsupported MIME type: audio/mp4' } }), { status: 400 }))
      .mockResolvedValue(sse('Olá'))
    vi.stubGlobal('fetch', fetch)
    expect(await transcribeAudio('k'.repeat(30), 'QUJD', 'audio/mp4')).toBe('Olá')
    expect(JSON.parse(fetch.mock.calls[1][1].body).contents[0].parts[0].inlineData.mimeType).toBe('audio/m4a')
  })

  it('renvoie une chaîne vide quand rien n’est audible', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(sse('(rien)')))
    expect(await transcribeAudio('k'.repeat(30), 'QUJD', 'audio/webm')).toBe('')
  })
})
