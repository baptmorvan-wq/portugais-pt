// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { listenOnce } from '../../src/platform/stt'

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
  constructor() {
    FakeRec.last = this
  }
  start() {}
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

beforeEach(() => {
  vi.useFakeTimers()
  ;(window as unknown as Record<string, unknown>).webkitSpeechRecognition = FakeRec
})
afterEach(() => vi.useRealTimers())

describe('écoute sans appui pour valider', () => {
  it('valide tout de suite quand le mot attendu est reconnu', async () => {
    const p = listenOnce({ accept: (t) => t.some((x) => x.toLowerCase() === 'cansado') })
    FakeRec.last.say('can')
    FakeRec.last.say('cansado')
    await expect(p).resolves.toEqual({ kind: 'result', transcripts: ['cansado'] })
    expect(FakeRec.last.aborted).toBe(true)
  })

  it('valide après un court silence, même sans résultat final', async () => {
    let done = false
    const p = listenOnce({ silenceMs: 1300 }).then((o) => ((done = true), o))
    FakeRec.last.say('estou')
    await vi.advanceTimersByTimeAsync(1000)
    FakeRec.last.say('estou cansada')
    await vi.advanceTimersByTimeAsync(1000)
    expect(done).toBe(false)
    await vi.advanceTimersByTimeAsync(400)
    await expect(p).resolves.toEqual({ kind: 'result', transcripts: ['estou cansada'] })
  })
})
