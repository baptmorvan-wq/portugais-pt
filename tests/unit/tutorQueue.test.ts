import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useDatabase } from '../../src/data/db'
import { askTutor, NetworkError } from '../../src/platform/ai'
import { enqueueQuestion, listQueue, queueCounts, sendQueued } from '../../src/platform/tutorQueue'

const sse = (text: string) =>
  new Response(`data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] })}\n\n`, { status: 200, headers: { 'Content-Type': 'text/event-stream' } })

let n = 0
beforeEach(() => {
  useDatabase('queue-' + n++)
})
afterEach(() => {
  vi.unstubAllGlobals()
})

const base = { conv: 'c1', context: 'Mot : estar', history: [] }

describe('file d’attente du robot (hors ligne)', () => {
  it('sans réseau, Gemini injoignable donne une NetworkError (la question peut attendre)', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Load failed')))
    await expect(askTutor('k'.repeat(30), '', [{ role: 'user', text: 'Olá ?' }])).rejects.toBeInstanceOf(NetworkError)
  })

  it('garde les questions puis les envoie dans l’ordre, avec le fil de la conversation', async () => {
    await enqueueQuestion({ ...base, text: 'Différence entre ser et estar ?' })
    await enqueueQuestion({ ...base, text: 'Et pour la météo ?' })
    expect((await queueCounts()).pending).toBe(2)

    const fetch = vi.fn().mockResolvedValueOnce(sse('**Ser** = permanent.')).mockResolvedValueOnce(sse('On dit **está calor**.'))
    vi.stubGlobal('fetch', fetch)
    const r = await sendQueued('k'.repeat(30))
    expect(r).toEqual({ answered: 2, failed: 0 })
    const q = await listQueue()
    expect(q.map((x) => x.answer)).toEqual(['**Ser** = permanent.', 'On dit **está calor**.'])
    // La 2e question est envoyée avec la 1re et sa réponse.
    const body = JSON.parse(fetch.mock.calls[1][1].body)
    expect(body.contents.map((c: { parts: { text: string }[] }) => c.parts[0].text)).toEqual(['Différence entre ser et estar ?', '**Ser** = permanent.', 'Et pour la météo ?'])
    expect(await queueCounts()).toEqual({ pending: 0, answered: 2, unseen: 2 })
  })

  it('question vocale : transcrite au moment de l’envoi, puis répondue', async () => {
    await enqueueQuestion({ ...base, text: '', audio: 'AAAA', audioType: 'audio/mp4', seconds: 3 })
    const fetch = vi.fn().mockResolvedValueOnce(sse('Comment on dit fatigué ?')).mockResolvedValueOnce(sse('**Cansado**.'))
    vi.stubGlobal('fetch', fetch)
    await sendQueued('k'.repeat(30))
    const [q] = await listQueue()
    expect(q.transcript).toBe('Comment on dit fatigué ?')
    expect(q.status).toBe('answered')
    expect(JSON.parse(fetch.mock.calls[0][1].body).contents[0].parts[0].inlineData.mimeType).toBe('audio/mp4')
  })

  it('réseau perdu en route : on s’arrête, les questions restantes attendent', async () => {
    await enqueueQuestion({ ...base, text: 'Q1' })
    await enqueueQuestion({ ...base, text: 'Q2' })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(sse('R1')).mockRejectedValue(new TypeError('Load failed')))
    const r = await sendQueued('k'.repeat(30))
    expect(r.answered).toBe(1)
    expect(r.stoppedBy).toMatch(/réseau/)
    expect((await listQueue()).map((x) => x.status)).toEqual(['answered', 'pending'])
  })
})
