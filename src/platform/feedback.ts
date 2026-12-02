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

export const sfx = {
  correct() {
    tone(784, 0, 0.12, 'triangle')
    tone(1175, 0.08, 0.2, 'triangle')
  },
  wrong() {
    tone(220, 0, 0.18, 'sawtooth', 0.08)
    tone(185, 0.1, 0.22, 'sawtooth', 0.07)
  },
  tap() {
    tone(660, 0, 0.05, 'sine', 0.06)
  },
  complete() {
    ;[523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.09, 0.22, 'triangle', 0.14))
  },
  /** À appeler lors d'un premier toucher pour débloquer l'audio sur iOS. */
  unlock() {
    audio()
  },
}

export function vibrationSupported(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function'
}

export function vibrate(pattern: number | number[]) {
  if (vibrationSupported()) navigator.vibrate(pattern)
}
