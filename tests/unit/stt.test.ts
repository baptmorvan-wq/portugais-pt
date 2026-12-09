// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { listenOnce } from '../../src/platform/stt'
import { captureActive } from '../../src/platform/mic'

class FakeRec {
  static last: FakeRec
  lang = ''
  interimResults = false
  maxAlternatives = 1
  continuous = false
  aborted = false
  onresult: ((e: unknown) => void) | null = null
  onerror: ((e: unknown) => void) | null = null
  onend: (() => void) | null = null
  static count = 0
  started = 0
  constructor() {
    FakeRec.last = this
    FakeRec.count++
  }
  start() {
    this.started = Date.now()
  }
  stop() {}
  abort() {
    this.aborted = true
  }
  /** Résultat intermédiaire (jamais « final », comme sur iPhone). */
  say(text: string) {
    const r = Object.assign([{ transcript: text }], { isFinal: false })
    this.onresult?.({ results: [r] })
  }
}

/** Le micro partagé est touché avant de lancer la dictée : on laisse passer ce moment. */
const ready = () => vi.advanceTimersByTimeAsync(0)

beforeEach(() => {
  vi.useFakeTimers()
  FakeRec.count = 0
  const track = { readyState: 'live', muted: false, enabled: true, stop: vi.fn() }
  const stream = { getAudioTracks: () => [track], getTracks: () => [track] }
  Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: vi.fn().mockResolvedValue(stream) }, configurable: true })
  Object.defineProperty(navigator, 'audioSession', { value: { type: 'playback' }, configurable: true })
  ;(window as unknown as Record<string, unknown>).webkitSpeechRecognition = FakeRec
})
afterEach(() => vi.useRealTimers())

describe('écoute sans appui pour valider', () => {
  it('valide tout de suite quand le mot attendu est reconnu', async () => {
    const p = listenOnce({ accept: (t) => t.some((x) => x.toLowerCase() === 'cansado') })
    await ready()
    FakeRec.last.say('can')
    FakeRec.last.say('cansado')
    await expect(p).resolves.toEqual({ kind: 'result', transcripts: ['cansado'] })
    expect(FakeRec.last.aborted).toBe(true)
  })

  it('valide après un court silence, même sans résultat final', async () => {
    let done = false
    const p = listenOnce({ silenceMs: 1300 }).then((o) => ((done = true), o))
    await ready()
    FakeRec.last.say('estou')
    await vi.advanceTimersByTimeAsync(1000)
    FakeRec.last.say('estou cansada')
    await vi.advanceTimersByTimeAsync(1000)
    expect(done).toBe(false)
    await vi.advanceTimersByTimeAsync(400)
    await expect(p).resolves.toEqual({ kind: 'result', transcripts: ['estou cansada'] })
  })
})

describe('micro puis sons', () => {
  const session = () => (navigator as unknown as { audioSession: { type: string } }).audioSession.type

  it('rend le haut-parleur (session « lecture ») dès la fin de l’écoute', async () => {
    const p = listenOnce({ accept: (t) => t.includes('olá') })
    await ready()
    expect(session()).toBe('play-and-record')
    expect(captureActive()).toBe(true)
    FakeRec.last.say('olá')
    await p
    expect(session()).toBe('playback')
    expect(captureActive()).toBe(false)
  })

  it('rend aussi le haut-parleur quand on quitte l’exercice pendant l’écoute', async () => {
    const { cancelListening } = await import('../../src/platform/stt')
    const p = listenOnce()
    await ready()
    cancelListening()
    await expect(p).resolves.toEqual({ kind: 'nothing' })
    expect(session()).toBe('playback')
    expect(FakeRec.count).toBe(1) // pas de relance après un abandon
  })

  it('relance une fois la dictée quand l’iPhone l’arrête aussitôt sans rien entendre', async () => {
    const p = listenOnce({ accept: (t) => t.includes('obrigado') })
    await ready()
    FakeRec.last.onerror?.({ error: 'audio-capture' })
    await vi.advanceTimersByTimeAsync(300)
    expect(FakeRec.count).toBe(2)
    FakeRec.last.say('obrigado')
    await expect(p).resolves.toEqual({ kind: 'result', transcripts: ['obrigado'] })
  })

  it('ne relance qu’une fois', async () => {
    const p = listenOnce()
    await ready()
    FakeRec.last.onend?.()
    await vi.advanceTimersByTimeAsync(300)
    FakeRec.last.onend?.()
    await vi.advanceTimersByTimeAsync(700)
    await expect(p).resolves.toEqual({ kind: 'nothing' })
    expect(FakeRec.count).toBe(2)
  })
})

describe('mode « c’est moi qui envoie »', () => {
  it('ne coupe pas sur un silence, relance la dictée et garde tout jusqu’à « Envoyer »', async () => {
    const { stopListening } = await import('../../src/platform/stt')
    const seen: string[] = []
    let done = false
    const p = listenOnce({ manual: true, onText: (t) => seen.push(t) }).then((o) => ((done = true), o))
    await ready()
    expect(FakeRec.last.continuous).toBe(true)
    FakeRec.last.say('não estava')
    await vi.advanceTimersByTimeAsync(5000) // longue pause pour réfléchir
    expect(done).toBe(false)
    // L'iPhone arrête la dictée tout seul : on la relance et on ajoute la suite.
    FakeRec.last.onend?.()
    await vi.advanceTimersByTimeAsync(300)
    expect(FakeRec.count).toBe(2)
    FakeRec.last.say('no trabalho')
    expect(seen.at(-1)).toBe('não estava no trabalho')
    await vi.advanceTimersByTimeAsync(20000)
    expect(done).toBe(false)
    stopListening()
    FakeRec.last.onend?.() // fin après l'appui : pas de relance
    await vi.advanceTimersByTimeAsync(1000)
    await expect(p).resolves.toEqual({ kind: 'result', transcripts: ['não estava no trabalho'] })
    expect(FakeRec.count).toBe(2)
  })

  it('valide quand même tout de suite le mot attendu', async () => {
    const p = listenOnce({ manual: true, accept: (t) => t.includes('cansado') })
    await ready()
    FakeRec.last.say('cansado')
    await expect(p).resolves.toEqual({ kind: 'result', transcripts: ['cansado'] })
  })

  it('« Recommencer » ne garde pas ce qui a été entendu', async () => {
    const { cancelListening } = await import('../../src/platform/stt')
    const p = listenOnce({ manual: true })
    await ready()
    FakeRec.last.say('sim estava')
    cancelListening()
    await expect(p).resolves.toEqual({ kind: 'nothing' })
  })
})

describe('morceaux recollés', async () => {
  const { joinSegments } = await import('../../src/platform/stt')
  it('retire un morceau répété par Safari', () => {
    expect(joinSegments(['Não', 'não', 'estava em casa'])).toBe('Não estava em casa')
  })
})
