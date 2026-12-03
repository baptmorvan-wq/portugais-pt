// Sons (Web Audio, générés : aucun fichier) et vibrations.
// Les vibrations n'existent pas dans Safari sur iPhone : on ne les simule pas.

let ctx: AudioContext | null = null

function audio(): AudioContext | null {
  try {
    // iOS peut fermer le contexte audio (rare) : on en recrée un.
    if (ctx && (ctx.state as string) === 'closed') ctx = null
    if (!ctx) {
      const nav = navigator as unknown as { audioSession?: { type: string } }
      // iOS 17+ : évite que le bouton silencieux coupe les sons de l'app.
      if (nav.audioSession) nav.audioSession.type = 'playback'
      const C = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      ctx = new C()
    }
    // iOS met le contexte en pause (« suspended ») ou l'« interrompt » (« interrupted ») après la
    // lecture d'un enregistrement, un appel ou un passage en arrière-plan : on le relance à chaque fois.
    if (ctx.state !== 'running') void ctx.resume().catch(() => undefined)
    return ctx
  } catch {
    return null
  }
}

/** Joue `play` dès que le contexte audio tourne (iOS peut mettre un instant à le relancer). */
function whenRunning(c: AudioContext, play: () => void) {
  if (c.state === 'running') return play()
  let done = false
  const go = () => {
    if (done) return
    done = true
    play()
  }
  c.resume().then(go, go)
  setTimeout(go, 250)
}

function tone(freq: number, start: number, dur: number, type: OscillatorType = 'sine', gain = 0.18) {
  const c = audio()
  if (!c) return
  whenRunning(c, () => toneNow(c, freq, start, dur, type, gain))
}

function toneNow(c: AudioContext, freq: number, start: number, dur: number, type: OscillatorType, gain: number) {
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
type SampleName = 'correct' | 'wrong' | 'tap' | 'combo' | 'complete' | 'pair'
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

/**
 * iPhone / iPad : on joue les sons avec un lecteur audio classique, comme les enregistrements
 * de mots (que Baptiste entend). Web Audio y est trop capricieux : coupé par le bouton
 * silencieux, interrompu après un enregistrement, bloqué tant qu'un toucher ne l'a pas débloqué.
 */
const IOS =
  typeof navigator !== 'undefined' &&
  (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1))

function sample(name: SampleName, fallback: () => void, gain = 0.8, rate = 1) {
  if (IOS) return playElement(name, gain, rate)
  const c = audio()
  const buf = buffers.get(name)
  if (!c) return
  if (buf === undefined) {
    void loadSample(name)
    // Pas encore chargé : le fichier joué par un lecteur classique plutôt qu'un bip de secours.
    return c.state === 'running' ? fallback() : playElement(name, gain, rate)
  }
  if (buf === null) return fallback()
  // iPhone : si le contexte Web Audio n'est pas (encore) actif, on joue le même fichier avec un
  // lecteur audio classique, comme les enregistrements de mots, qui eux fonctionnent toujours.
  if (c.state !== 'running') {
    void c.resume().catch(() => undefined)
    playElement(name, gain, rate)
    return
  }
  whenRunning(c, () => {
    const src = c.createBufferSource()
    const g = c.createGain()
    src.buffer = buf
    src.playbackRate.value = rate
    g.gain.value = gain
    src.connect(g).connect(c.destination)
    src.start()
    lastPath = 'webaudio'
  })
}

const elements = new Map<SampleName, HTMLAudioElement>()
let lastPath: 'webaudio' | 'element' | 'tone' | null = null

function playElement(name: SampleName, gain: number, rate: number) {
  try {
    let el = elements.get(name)
    if (!el) {
      el = new Audio(`${import.meta.env.BASE_URL}sfx/${name}.mp3`)
      el.preload = 'auto'
      elements.set(name, el)
    }
    el.volume = Math.min(1, gain)
    el.playbackRate = rate
    el.currentTime = 0
    lastPath = 'element'
    void el.play().catch(() => undefined)
  } catch {
    /* rien */
  }
}

/** Joue un buffer vide : astuce classique pour « débloquer » l'audio d'iOS pendant un toucher. */
function silentKick(c: AudioContext) {
  try {
    const b = c.createBuffer(1, 1, 22050)
    const src = c.createBufferSource()
    src.buffer = b
    src.connect(c.destination)
    src.start(0)
  } catch {
    /* rien */
  }
}

/** État de l'audio, pour le bouton « Tester les sons » des Réglages. */
export function soundDiagnostics() {
  return {
    mode: IOS ? 'lecteur audio (iPhone)' : 'Web Audio',
    context: ctx?.state ?? 'absent',
    correctLoaded: buffers.get('correct') ? 'oui' : buffers.get('correct') === null ? 'échec' : 'pas encore',
    lastPath,
  }
}

// Retour au premier plan : on relance le contexte audio pour le prochain son.
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && ctx && ctx.state !== 'running') void ctx.resume().catch(() => undefined)
  })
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
    // iPhone : un lecteur audio de plus couperait l'enregistrement en cours ; pas de tic sonore.
    if (IOS) return
    sample('tap', () => tone(660, 0, 0.05, 'sine', 0.06), 0.5)
  },
  /** Petite paire trouvée (exercice d'association) : discret, pas le son de réussite complet. */
  pair() {
    sample('pair', () => tone(988, 0, 0.08, 'sine', 0.08), 0.6)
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
    if (IOS) {
      // Précharge les lecteurs pour que le premier son parte sans délai.
      ;(['correct', 'wrong', 'combo', 'complete', 'pair'] as SampleName[]).forEach((n) => {
        if (!elements.has(n)) {
          const el = new Audio(`${import.meta.env.BASE_URL}sfx/${n}.mp3`)
          el.preload = 'auto'
          elements.set(n, el)
        }
      })
      return
    }
    const c = audio()
    if (!c) return
    if (c.state !== 'running') silentKick(c)
    ;(['correct', 'wrong', 'tap', 'combo', 'complete', 'pair'] as SampleName[]).forEach((n) => void loadSample(n))
  },
}

export function vibrationSupported(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function'
}

export function vibrate(pattern: number | number[]) {
  if (vibrationSupported()) navigator.vibrate(pattern)
}
