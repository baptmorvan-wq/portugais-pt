// Sons (Web Audio, générés : aucun fichier) et vibrations.
// Les vibrations n'existent pas dans Safari sur iPhone : on ne les simule pas.

let ctx: AudioContext | null = null

function audio(): AudioContext | null {
  try {
    if (!ctx) {
      const nav = navigator as unknown as { audioSession?: { type: string } }
      // iOS 17+ : évite que le bouton silencieux coupe les sons de l'app.
      if (nav.audioSession) nav.audioSession.type = 'playback'
      const C = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      ctx = new C()
    }
    if (ctx.state === 'suspended') void ctx.resume()
    return ctx
  } catch {
    return null
  }
}

function tone(freq: number, start: number, dur: number, type: OscillatorType = 'sine', gain = 0.18) {
  const c = audio()
  if (!c) return
  const t0 = c.currentTime + start
  const o = c.createOscillator()
  const g = c.createGain()
  o.type = type
  o.frequency.setValueAtTime(freq, t0)
  g.gain.setValueAtTime(0.0001, t0)
  g.gain.exponentialRampToValueAtTime(gain, t0 + 0.012)
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur)
  o.connect(g).connect(c.destination)
  o.start(t0)
  o.stop(t0 + dur + 0.02)
}

// Sons enregistrés par des sound designers (kit gratuit snd.dev), lus via Web Audio
// pour une latence minimale. Repli sur des sons générés si un fichier manque.
type SampleName = 'correct' | 'wrong' | 'tap' | 'combo' | 'complete'
const buffers = new Map<SampleName, AudioBuffer | null>()
const loading = new Map<SampleName, Promise<void>>()

function loadSample(name: SampleName): Promise<void> {
  const c = audio()
  if (!c) return Promise.resolve()
  if (!loading.has(name)) {
    loading.set(
      name,
      fetch(`${import.meta.env.BASE_URL}sfx/${name}.mp3`)
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(r.status)))
        .then((b) => c.decodeAudioData(b))
        .then((buf) => void buffers.set(name, buf))
        .catch(() => void buffers.set(name, null)),
    )
  }
  return loading.get(name)!
}

function sample(name: SampleName, fallback: () => void, gain = 0.8, rate = 1) {
  const c = audio()
  const buf = buffers.get(name)
  if (!c) return
  if (buf === undefined) {
    void loadSample(name)
    return fallback()
  }
  if (buf === null) return fallback()
  const src = c.createBufferSource()
  const g = c.createGain()
  src.buffer = buf
  src.playbackRate.value = rate
  g.gain.value = gain
  src.connect(g).connect(c.destination)
  src.start()
}

export const sfx = {
  /** Réussite ; le son monte très légèrement avec la série de bonnes réponses. */
  correct(combo = 1) {
    const rate = Math.pow(2, Math.min(Math.max(combo - 1, 0), 4) / 24)
    sample('correct', () => {
      tone(784, 0, 0.12, 'triangle')
      tone(1175, 0.08, 0.2, 'triangle')
    }, 0.8, rate)
  },
  wrong() {
    sample('wrong', () => {
      tone(220, 0, 0.18, 'sawtooth', 0.08)
      tone(185, 0.1, 0.22, 'sawtooth', 0.07)
    }, 0.7)
  },
  tap() {
    sample('tap', () => tone(660, 0, 0.05, 'sine', 0.06), 0.5)
  },
  /** Série de bonnes réponses (3, 5, 10… d'affilée). */
  combo() {
    sample('combo', () => [659, 784, 988, 1319].forEach((f, i) => tone(f, i * 0.06, 0.16, 'triangle', 0.13)), 0.8)
  },
  complete() {
    sample('complete', () => [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.09, 0.22, 'triangle', 0.14)), 0.85)
  },
  /** À appeler lors d'un premier toucher pour débloquer l'audio sur iOS ; précharge les sons. */
  unlock() {
    if (!audio()) return
    ;(['correct', 'wrong', 'tap', 'combo', 'complete'] as SampleName[]).forEach((n) => void loadSample(n))
  },
}

export function vibrationSupported(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function'
}

export function vibrate(pattern: number | number[]) {
  if (vibrationSupported()) navigator.vibrate(pattern)
}
