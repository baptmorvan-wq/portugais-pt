// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { acquireMic, closeMic, releaseMic } from '../../src/platform/mic'

function fakeStream() {
  const track = { readyState: 'live', enabled: true, stop: vi.fn(() => (track.readyState = 'ended')) }
  return { track, stream: { getAudioTracks: () => [track], getTracks: () => [track] } as unknown as MediaStream }
}

afterEach(() => {
  closeMic()
  vi.useRealTimers()
})

describe('micro partagé', () => {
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
})
