// Sons (Web Audio, générés : aucun fichier) et vibrations.
// Les vibrations n'existent pas dans Safari sur iPhone : seule l'app native (Capacitor) les a,
// par le moteur haptique de l'iPhone.

import { registerPlugin } from '@capacitor/core'
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics'
import { captureActive, onPlaybackRestored } from './mic'
import { isNativeApp } from './native'

let ctx: AudioContext | null = null

type AudioSessionNav = { audioSession?: { type: string } }
/** iOS 17+ : session « lecture » = haut-parleur à plein volume, et le bouton silencieux ne coupe pas les sons. */
function playbackSession() {
  try {
    const nav = navigator as unknown as AudioSessionNav
    // Pendant une écoute, on n'y touche pas (sinon le micro serait coupé).
    if (nav.audioSession && !captureActive() && nav.audioSession.type !== 'playback') nav.audioSession.type = 'playback'
  } catch {
    /* rien */
  }
}

function newContext(): AudioContext {
  const C = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
  return new C()
}

function audio(): AudioContext | null {
  try {
    // iOS peut fermer le contexte audio (rare) : on en recrée un.
    if (ctx && (ctx.state as string) === 'closed') ctx = null
    playbackSession()
    if (!ctx) ctx = newContext()
    // iOS met le contexte en pause (« suspended ») ou l'« interrompt » (« interrupted ») après la
    // lecture d'un enregistrement, un appel ou un passage en arrière-plan : on le relance à chaque fois.
    if (ctx.state !== 'running') void ctx.resume().catch(() => undefined)
    return ctx
  } catch {
    return null
  }
}

/** Contexte Web Audio partagé (sons et voix), relancé si besoin. */
export function sharedAudioContext(): AudioContext | null {
  return typeof window === 'undefined' ? null : audio()
}

/** Joue `play` dès que le contexte audio tourne (iOS peut mettre un instant à le relancer). */
export function whenRunning(c: AudioContext, play: () => void) {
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

// Sons d'interface : fichiers MP3 (kit SND, licence MIT, et sons de synthèse maison, voir
// scripts/gen_sfx.py), décodés à l'avance et joués via Web Audio : c'est le seul moyen d'avoir
// un son exactement au moment du toucher. Un lecteur audio classique sert de secours tant que
// l'iPhone n'a pas encore autorisé Web Audio (il ajoute ~0,1 à 0,3 s de délai).

/** Sons de réussite proposés dans Réglages › Sons. */
export const SUCCESS_SOUNDS = [
  { id: 'soft', label: 'Doux' },
  { id: 'snd-notif', label: 'Notification' },
  { id: 'snd-select', label: 'Sélection douce' },
  { id: 'snd-chime', label: 'Carillon' },
  { id: 'snd-pop', label: 'Pop' },
  { id: 'cloche', label: 'Cloche, deux notes' },
  { id: 'marimba', label: 'Marimba' },
] as const
/** Petits sons « paire trouvée » (exercice Associer), proposés dans Réglages › Sons. */
export const PAIR_SOUNDS = [
  { id: 'zen-drop', label: 'Goutte feutrée' },
  { id: 'snd-toggle', label: 'Clic doux' },
  { id: 'snd-tap', label: 'Tap' },
  { id: 'snd-bulle', label: 'Bulle' },
  { id: 'goutte', label: 'Goutte' },
  { id: 'clochette', label: 'Clochette' },
] as const

let choice = { success: 'soft', pair: 'zen-drop' }
export function setSoundChoices(c: { success?: string; pair?: string }) {
  choice = { success: c.success ?? choice.success, pair: c.pair ?? choice.pair }
  preload()
}

let loadError: string | null = null
const buffers = new Map<string, AudioBuffer | null>()
const loading = new Map<string, Promise<void>>()
const url = (file: string) => `${import.meta.env.BASE_URL}sfx/${file}.mp3`

function loadSample(file: string): Promise<void> {
  const c = audio()
  if (!c) return Promise.resolve()
  if (!loading.has(file)) {
    loading.set(
      file,
      fetch(url(file))
        // Dans l'app iPhone, les MP3 embarqués arrivent avec le statut 0 (réponse « fichier », pas HTTP).
        .then((r) => (r.ok || r.status === 0 ? r.arrayBuffer() : Promise.reject(r.status)))
        .then((b) => (b.byteLength ? b : Promise.reject(new Error('fichier vide'))))
        .then((b) => c.decodeAudioData(b))
        .then((buf) => void buffers.set(file, buf))
        .catch((e) => {
          loadError = `${file} : ${typeof e === 'number' ? 'HTTP ' + e : ((e as Error)?.name ?? '') + ' ' + ((e as Error)?.message ?? e)}`
          buffers.set(file, null)
        }),
    )
  }
  return loading.get(file)!
}

/** Précharge les sons des didacticiels (au lancement d'un didacticiel). */
export function preloadTutoSounds() {
  ;['tuto-swim', 'tuto-blub', 'tuto-pop', 'tuto-done'].forEach((f) => void loadSample(f))
}

/** Précharge tous les sons proposés (écran Réglages), pour des aperçus sans délai. */
export function preloadAllSounds() {
  SUCCESS_SOUNDS.forEach((s) => void loadSample('success-' + s.id))
  PAIR_SOUNDS.forEach((s) => void loadSample('pair-' + s.id))
}

const files = () => ['success-' + choice.success, 'pair-' + choice.pair, 'wrong', 'almost', 'combo', 'complete', 'tap', 'next', 'new-word', 'goal', 'streak']
function preload() {
  files().forEach((f) => void loadSample(f))
}

let lastPath: 'webaudio' | 'element' | 'tone' | null = null

function sample(file: string, fallback: () => void, gain = 0.8, rate = 1) {
  const c = audio()
  if (!c) return playElement(file, gain, rate)
  const buf = buffers.get(file)
  if (c.state === 'running' && buf) {
    const src = c.createBufferSource()
    const g = c.createGain()
    src.buffer = buf
    src.playbackRate.value = rate
    g.gain.value = gain
    src.connect(g).connect(c.destination)
    src.start(0)
    lastPath = 'webaudio'
    return
  }
  if (buf === undefined) void loadSample(file)
  // Fichier impossible à décoder pour Web Audio : on le joue quand même avec le lecteur classique
  // (c'est le vrai son choisi, pas un bip de secours). Le bip ne sert que si l'app est sans fichiers.
  if (buf === null) {
    if (navigator.onLine === false && !isNativeApp()) {
      lastPath = 'tone'
      return fallback()
    }
    return playElement(file, gain, rate)
  }
  // Web Audio pas encore prêt (iPhone avant le premier toucher autorisé) : lecteur classique.
  void c.resume().catch(() => undefined)
  playElement(file, gain, rate)
}

const elements = new Map<string, HTMLAudioElement>()
function playElement(file: string, gain: number, rate: number) {
  try {
    let el = elements.get(file)
    if (!el) {
      el = new Audio(url(file))
      el.preload = 'auto'
      elements.set(file, el)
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
    context: ctx?.state ?? 'absent',
    loaded: files().filter((f) => buffers.get(f)).length + '/' + files().length,
    lastPath,
    loadError,
  }
}

/**
 * Après le micro, iOS laisse souvent le contexte audio bloqué (« interrupted ») : plus aucun son
 * jusqu'à la relance de l'app. On le relance, et s'il reste bloqué on en crée un neuf (les sons
 * déjà décodés restent utilisables).
 */
let stuck = false
function wakeAudio() {
  if (!ctx) return
  playbackSession()
  const old = ctx
  if (old.state === 'running') {
    // Même « running », iOS peut avoir perdu la sortie : un son vide la reconnecte.
    silentKick(old)
    return
  }
  stuck = true
  void old.resume().catch(() => undefined)
  setTimeout(() => {
    if (ctx !== old || old.state === 'running' || captureActive()) {
      stuck = false
      return
    }
    try {
      void old.close().catch(() => undefined)
    } catch {
      /* rien */
    }
    try {
      ctx = newContext()
    } catch {
      ctx = null
    }
    stuck = false
  }, 400)
}
if (typeof window !== 'undefined') onPlaybackRestored(wakeAudio)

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
    sample('success-' + choice.success, () => {
      tone(784, 0, 0.12, 'triangle')
      tone(1175, 0.08, 0.2, 'triangle')
    }, 0.8, rate)
  },
  /** Aperçu d'un son de réussite (Réglages). */
  previewSuccess(id: string) {
    sample('success-' + id, () => undefined, 0.8)
  },
  previewPair(id: string) {
    sample('pair-' + id, () => undefined, 0.7)
  },
  wrong() {
    sample('wrong', () => {
      tone(220, 0, 0.18, 'sawtooth', 0.08)
      tone(185, 0.1, 0.22, 'sawtooth', 0.07)
    }, 0.7)
  },
  /** « Presque ! » : mot proche du sens, ni victoire ni erreur. */
  almost() {
    sample('almost', () => tone(659, 0, 0.16, 'sine', 0.1), 0.75)
  },
  /** Passage à la carte suivante : souffle léger. */
  next() {
    sample('next', () => undefined, 0.6)
  },
  /** Apparition d'un mot jamais vu. */
  newWord() {
    sample('new-word', () => tone(880, 0, 0.2, 'sine', 0.08), 0.7)
  },
  /** Objectif du jour atteint (remplace le son de fin de leçon ce jour-là). */
  goal() {
    sample('goal', () => [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.09, 0.22, 'triangle', 0.14)), 0.85)
  },
  /** Série prolongée : souffle qui monte puis étincelle quand la flamme s'allume (0,7 s). */
  streak() {
    sample('streak', () => [392, 523, 659, 1047].forEach((f, i) => tone(f, 0.45 + i * 0.08, 0.3, 'triangle', 0.13)), 0.85)
  },
  tap() {
    sample('tap', () => tone(660, 0, 0.05, 'sine', 0.06), 0.5)
  },
  /** Paire trouvée (Associer) : petit son discret qui monte d'un ton à chaque paire. */
  pair(index = 0) {
    const rate = Math.pow(2, (Math.min(index, 4) * 2) / 12)
    sample('pair-' + choice.pair, () => tone(988, 0, 0.08, 'sine', 0.08), 0.7, rate)
  },
  /** Série de bonnes réponses (3, 5, 10… d'affilée). */
  combo() {
    sample('combo', () => [659, 784, 988, 1319].forEach((f, i) => tone(f, i * 0.06, 0.16, 'triangle', 0.13)), 0.8)
  },
  complete() {
    sample('complete', () => [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.09, 0.22, 'triangle', 0.14)), 0.85)
  },
  /** Didacticiels de Sardi (sons aquatiques calculés par scripts/gen_tuto_sfx.py). Sardi nage jusqu'à sa place. */
  tutoSwim() {
    sample('tuto-swim', () => undefined, 0.8)
  },
  /** Sardi se met à parler : deux ou trois bulles. */
  tutoBlub() {
    sample('tuto-blub', () => undefined, 0.75)
  },
  /** L'élève a touché le bon bouton : une bulle éclate. */
  tutoPop() {
    sample('tuto-pop', () => undefined, 0.8)
  },
  /** Fin du didacticiel : gerbe de bulles qui montent. */
  tutoDone() {
    sample('tuto-done', () => undefined, 0.8)
  },
  /** À appeler à chaque toucher tant que l'audio n'est pas actif : débloque iOS et précharge. */
  unlock() {
    const c = audio()
    if (!c) return
    if (c.state !== 'running') {
      silentKick(c)
      // « interrupted » : état bloqué d'iOS, que resume() ne débloque pas toujours.
      if ((c.state as string) === 'interrupted' && !stuck && !captureActive()) wakeAudio()
    }
    preload()
  },
}

export function vibrationSupported(): boolean {
  return isNativeApp() || (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function')
}

/** Motifs de vibration de Fala, dessinés sur mesure dans l'app iPhone (ios/App/App/AppDelegate.swift). */
export type HapticName = 'correct' | 'almost' | 'wrong' | 'mismatch' | 'next' | 'tap' | 'pair' | 'combo' | 'complete' | 'goal' | 'newword' | 'streak'

const FalaHaptics = registerPlugin<{ play(o: { name: HapticName }): Promise<void> }>('FalaHaptics')

/** Joue un motif de vibration, en même temps que le son du même moment. */
let lastHaptic = 0
export function haptic(name: HapticName) {
  const now = Date.now()
  // Le tic d'un bouton ne vient pas brouiller la vibration de la réponse jouée au même toucher.
  if (name === 'tap' && now - lastHaptic < 80) return
  if (name !== 'tap') lastHaptic = now
  if (isNativeApp()) {
    void FalaHaptics.play({ name }).catch(() => {
      // App plus ancienne sans motifs sur mesure : vibrations standard d'iOS.
      const p = name === 'wrong' ? Haptics.notification({ type: NotificationType.Error })
        : name === 'complete' || name === 'goal' || name === 'combo' || name === 'streak' ? Haptics.notification({ type: NotificationType.Success })
        : Haptics.impact({ style: ImpactStyle.Light })
      void p.catch(() => undefined)
    })
    return
  }
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return
  const web: Record<HapticName, number | number[]> = {
    correct: 30, almost: [25, 200, 15], wrong: [60, 40, 60], mismatch: 50, next: 10, tap: 8, pair: 20, combo: [20, 150, 25, 150, 30, 150, 40], complete: [20, 230, 20, 230, 20, 230, 120], goal: [30, 90, 150], newword: [15, 110, 35],
    streak: [8, 120, 10, 90, 12, 70, 14, 50, 16, 40, 18, 30, 160, 80, 25, 190, 30],
  }
  navigator.vibrate(web[name])
}

/** Ancienne interface : une impulsion courte = réussite, un motif (tableau) = erreur. */
export function vibrate(pattern: number | number[]) {
  haptic(Array.isArray(pattern) ? 'wrong' : 'correct')
}
