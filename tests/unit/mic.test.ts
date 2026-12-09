// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { acquireMic, closeIdleMic, closeMic, onPlaybackRestored, releaseMic } from '../../src/platform/mic'

function fakeStream() {
  const track = { readyState: 'live', muted: false, enabled: true, stop: vi.fn(() => (track.readyState = 'ended')) }
  return { track, stream: { getAudioTracks: () => [track], getTracks: () => [track] } as unknown as MediaStream }
}

afterEach(() => {
  closeMic()
  vi.useRealTimers()
})

describe('micro partagé', () => {
  it('une voix qui joue ferme le micro en sourdine, mais jamais un micro en cours d’usage', async () => {
    const { track, stream } = fakeStream()
    Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: vi.fn().mockResolvedValue(stream) }, configurable: true })
    await acquireMic()
    closeIdleMic()
    expect(track.stop).not.toHaveBeenCalled()
    releaseMic()
    closeIdleMic()
    expect(track.stop).toHaveBeenCalled()
  })

  it('ne demande le micro qu’une fois et le réutilise', async () => {
    vi.useFakeTimers()
    const { track, stream } = fakeStream()
    const getUserMedia = vi.fn().mockResolvedValue(stream)
    Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia }, configurable: true })

    await acquireMic()
    releaseMic()
    expect(track.enabled).toBe(false) // en sourdine entre deux usages
    expect(track.stop).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(5 * 60 * 1000)
    await acquireMic()
    expect(track.enabled).toBe(true)
    releaseMic()
    expect(getUserMedia).toHaveBeenCalledTimes(1)

    // Après un long moment sans usage, on coupe vraiment.
    await vi.advanceTimersByTimeAsync(16 * 60 * 1000)
    expect(track.stop).toHaveBeenCalled()
  })
  it('rouvre le micro si iOS l’a coupé (flux « muted »)', async () => {
    const a = fakeStream()
    const b = fakeStream()
    const getUserMedia = vi.fn().mockResolvedValueOnce(a.stream).mockResolvedValueOnce(b.stream)
    Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia }, configurable: true })
    await acquireMic()
    releaseMic()
    ;(a.track as { muted: boolean }).muted = true
    expect(await acquireMic()).toBe(b.stream)
    expect(a.track.stop).toHaveBeenCalled()
    releaseMic()
  })

  it('remet la session audio en « lecture » quand plus rien n’écoute', async () => {
    const { stream } = fakeStream()
    Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: vi.fn().mockResolvedValue(stream) }, configurable: true })
    const nav = { type: 'playback' }
    Object.defineProperty(navigator, 'audioSession', { value: nav, configurable: true })
    const restored = vi.fn()
    const off = onPlaybackRestored(restored)
    await acquireMic()
    expect(nav.type).toBe('play-and-record')
    releaseMic()
    expect(nav.type).toBe('playback')
    expect(restored).toHaveBeenCalledTimes(1)
    off()
  })
})
