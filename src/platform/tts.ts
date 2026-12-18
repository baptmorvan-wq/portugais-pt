// Audio : fichiers MP3 pré-générés (voix neuronale pt-PT) en priorité,
// sinon synthèse vocale de l'appareil avec une voix pt-PT si elle existe.
import { hashText } from '../core/text'
import { closeIdleMic, lastCaptureEnd } from './mic'
import { sharedAudioContext, whenRunning } from './feedback'

let audioFiles = new Set<string>()
let voices: SpeechSynthesisVoice[] = []

// iPhone : une voix lancée sans toucher juste avant (nouveau mot affiché, question qui
// s'enchaîne, réponse après la question) est refusée si on crée un nouvel élément audio à
// chaque fois. Un élément audio déjà « débloqué » par un toucher, lui, peut rejouer ensuite
// n'importe quand. On garde donc un seul lecteur, débloqué au premier toucher dans l'app.
let player: HTMLAudioElement | null = null
let unlocked = false
/** Lecture en cours (pour savoir si une fin ou une erreur concerne encore la phrase actuelle). */
let playId = 0
let silentUrl: string | null = null

// Secours par Web Audio (le chemin des sons de validation), si l'élément audio refuse de jouer.
let source: AudioBufferSourceNode | null = null
let endSource: (() => void) | null = null
const decoded = new Map<string, Promise<AudioBuffer>>()

function loadBuffer(c: AudioContext, url: string): Promise<AudioBuffer> {
  let p = decoded.get(url)
  if (!p) {
    p = fetch(url)
      .then((r) => {
        // Statut 0 : fichier embarqué dans l'app iPhone (réponse « fichier », pas HTTP).
        if (!r.ok && r.status !== 0) throw new Error(String(r.status))
        return r.arrayBuffer()
      })
      .then((b) => new Promise<AudioBuffer>((res, rej) => c.decodeAudioData(b, res, rej)))
    p.catch(() => decoded.delete(url))
    decoded.set(url, p)
    // On ne garde que les derniers mots entendus.
    if (decoded.size > 40) decoded.delete(decoded.keys().next().value as string)
  }
  return p
}

/** Lit le fichier par Web Audio. Résout « false » si ce chemin n'a pas marché (on passe à l'élément audio). */
async function playWebAudio(url: string, id: number): Promise<boolean> {
  const c = sharedAudioContext()
  if (!c) return false
  let buf: AudioBuffer
  try {
    buf = await loadBuffer(c, url)
  } catch {
    return false
  }
  if (playId !== id) return true
  return new Promise<boolean>((resolve) => {
    whenRunning(c, () => {
      if (playId !== id) return resolve(true)
      if (c.state !== 'running') return resolve(false)
      try {
        const src = c.createBufferSource()
        src.buffer = buf
        src.connect(c.destination)
        source = src
        const done = () => {
          if (source === src) source = null
          if (endSource === done) endSource = null
          resolve(true)
        }
        endSource = done
        src.onended = done
        src.start()
      } catch {
        resolve(false)
      }
    })
  })
}

function getPlayer(): HTMLAudioElement {
  if (!player) {
    player = new Audio()
    player.preload = 'auto'
    player.setAttribute('playsinline', '')
  }
  return player
}

/** Un dixième de seconde de silence (WAV), pour débloquer le lecteur sans bruit. */
function silence(): string {
  if (silentUrl) return silentUrl
  const rate = 8000
  const n = rate / 10
  const buf = new ArrayBuffer(44 + n)
  const v = new DataView(buf)
  const str = (o: number, t: string) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)))
  str(0, 'RIFF')
  v.setUint32(4, 36 + n, true)
  str(8, 'WAVE')
  str(12, 'fmt ')
  v.setUint32(16, 16, true)
  v.setUint16(20, 1, true)
  v.setUint16(22, 1, true)
  v.setUint32(24, rate, true)
  v.setUint32(28, rate, true)
  v.setUint16(32, 1, true)
  v.setUint16(34, 8, true)
  str(36, 'data')
  v.setUint32(40, n, true)
  for (let i = 0; i < n; i++) v.setUint8(44 + i, 128)
  silentUrl = URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }))
  return silentUrl
}

/** À appeler pendant un toucher : débloque la lecture des voix pour la suite. */
export function unlockVoices() {
  if (unlocked) return
  try {
    const a = getPlayer()
    // Une voix est déjà en cours (lancée par ce même toucher) : elle suffit à débloquer.
    if (!a.paused) {
      unlocked = true
      return
    }
    const id = playId
    a.src = silence()
    a.play()
      .then(() => {
        unlocked = true
        if (playId === id) a.pause()
      })
      .catch(() => undefined)
  } catch {
    /* rien */
  }
  // Voix de l'appareil (secours) : iOS la bloque aussi tant qu'aucun toucher ne l'a lancée.
  try {
    if (typeof speechSynthesis !== 'undefined' && !speechSynthesis.speaking) {
      const u = new SpeechSynthesisUtterance(' ')
      u.volume = 0
      speechSynthesis.speak(u)
    }
  } catch {
    /* rien */
  }
}

if (typeof document !== 'undefined') {
  const onTouch = () => {
    unlockVoices()
    if (unlocked) {
      document.removeEventListener('touchend', onTouch, true)
      document.removeEventListener('click', onTouch, true)
    }
  }
  document.addEventListener('touchend', onTouch, true)
  document.addEventListener('click', onTouch, true)
}
export function setAudioFiles(files: Set<string>) {
  audioFiles = files
}

/**
 * Fichiers encore en voix Piper (voix libre de secours, peu nette, masculine) : tant que la voix
 * neuronale n'est pas faite, la voix pt-PT de l'iPhone est plus compréhensible (retour du 09/12).
 */
let piperFiles = new Set<string>()
export function setPiperFiles(files: Set<string>) {
  piperFiles = files
}

/** Phrases avec une vraie voix lente (mots séparés, générée à part). */
let slowFiles = new Set<string>()
export function setSlowFiles(files: Set<string>) {
  slowFiles = files
}

function loadVoices() {
  if (typeof speechSynthesis === 'undefined') return
  voices = speechSynthesis.getVoices()
}
if (typeof speechSynthesis !== 'undefined') {
  loadVoices()
  speechSynthesis.addEventListener?.('voiceschanged', loadVoices)
}

/** Qualité d'une voix d'iPhone : premium > améliorée > compacte. */
function voiceRank(v: SpeechSynthesisVoice): number {
  const id = `${v.voiceURI} ${v.name}`.toLowerCase()
  if (id.includes('premium')) return 0
  if (id.includes('enhanced') || id.includes('amélior')) return 1
  return 2
}

/** Voix pt-PT de l'appareil (jamais pt-BR), les plus nettes d'abord. */
export function ptVoices(): SpeechSynthesisVoice[] {
  loadVoices()
  return voices.filter((v) => /^pt[-_]PT$/i.test(v.lang)).sort((a, b) => voiceRank(a) - voiceRank(b))
}

export function hasAudioFile(text: string): boolean {
  return audioFiles.has(hashText(text))
}

export interface AudioStatus {
  files: number
  deviceVoice: string | null
}

export function audioStatus(): AudioStatus {
  const v = ptVoices()
  return { files: audioFiles.size, deviceVoice: v[0]?.name ?? null }
}

/** Vrai si on peut faire écouter ce texte en pt-PT. */
export function canSpeak(text?: string): boolean {
  if (text && hasAudioFile(text)) return true
  return ptVoices().length > 0 || audioFiles.size > 0
}

export function stop() {
  playId++
  if (player && !player.paused) player.pause()
  if (source) {
    try {
      source.onended = null
      source.stop()
    } catch {
      /* rien */
    }
    source = null
  }
  endSource?.()
  endSource = null
  // iOS : appeler cancel() juste avant speak() peut faire taire la phrase suivante.
  if (typeof speechSynthesis !== 'undefined' && (speechSynthesis.speaking || speechSynthesis.pending)) speechSynthesis.cancel()
}

export interface SpeakOptions {
  slow?: boolean
  slowRate?: number
  voiceURI?: string
}

/** Lit un texte en portugais européen. Résout quand la lecture est finie. */
export function speak(text: string, opts: SpeakOptions = {}): Promise<void> {
  stop()
  closeIdleMic()
  const h = hashText(text)
  // Voix lente d'une phrase : le fichier où les mots sont séparés, joué tel quel.
  const slowFile = opts.slow && slowFiles.has(h)
  const rate = opts.slow && !slowFile ? (opts.slowRate ?? 0.7) : 1
  // Voix Piper peu nette : la voix de l'iPhone à la place, si elle existe (mots séparés en lent).
  if (audioFiles.has(h) && piperFiles.has(h) && !slowFile && ptVoices().length) {
    const id = playId
    if (opts.slow && text.trim().split(/\s+/).length > 1) return speakDeviceWords(text, opts.voiceURI, id)
    return speakDevice(text, rate, opts.voiceURI)
  }
  if (audioFiles.has(h)) {
    const id = playId
    const file = slowFile ? `${h}-lent2` : h
    return waitSpeaker().then(() => (playId === id ? playElement(text, file, rate, opts, id) : undefined))
  }
  return speakDevice(text, rate, opts.voiceURI)
}

/** Juste après le micro, l'iPhone rend le haut-parleur en quelques centaines de millisecondes. */
function waitSpeaker(): Promise<void> {
  const wait = 450 - (Date.now() - lastCaptureEnd())
  return wait > 0 ? new Promise((r) => setTimeout(r, wait)) : Promise.resolve()
}

/**
 * Voix : un seul élément audio, débloqué au premier toucher. Sur l'iPhone de Baptiste, c'est le
 * chemin qui sonne (la lecture par Web Audio restait muette, 09/12) ; Web Audio sert de secours.
 */
function playElement(text: string, h: string, rate: number, opts: SpeakOptions, id: number): Promise<void> {
  return new Promise((resolve) => {
    const a = getPlayer()
    let done = false
    const finish = () => {
      if (done) return
      done = true
      a.removeEventListener('ended', finish)
      a.removeEventListener('error', fallback)
      resolve()
    }
    // Fichier momentanément indisponible : la voix de l'appareil prend le relais cette fois-ci
    // (on ne l'écarte pas pour la suite : le réseau ou le cache peuvent revenir).
    const fallback = () => {
      if (done) return
      done = true
      a.removeEventListener('ended', finish)
      a.removeEventListener('error', fallback)
      if (playId !== id) return resolve()
      // Secours : Web Audio (chemin des sons de validation), puis la voix de l'appareil.
      void playWebAudio(`${import.meta.env.BASE_URL}audio/${h}.mp3`, id).then((ok) => (ok || playId !== id ? resolve() : speakDevice(text, rate, opts.voiceURI).then(resolve)))
    }
    a.addEventListener('ended', finish)
    a.addEventListener('error', fallback)
    a.src = `${import.meta.env.BASE_URL}audio/${h}.mp3`
    a.preservesPitch = true
    a.defaultPlaybackRate = rate
    a.playbackRate = rate
    // Coupée par une autre lecture ou par stop() : on n'attend pas la fin.
    a.addEventListener('pause', () => playId !== id && finish(), {
      once: true,
    })
    const start = () => {
      if (playId !== id) return finish()
      a.play().then(
        () => {
          unlocked = true
        },
        // iOS refuse parfois la lecture juste après le micro (le temps de rendre le haut-parleur) :
        // on réessaie une fois avant de passer à la voix de l'appareil.
        () =>
          setTimeout(() => {
            if (playId !== id) return finish()
            a.play().catch(fallback)
          }, 250),
      )
    }
    start()
  })
}

/** Voix lente de l'appareil : un mot à la fois, avec un court silence entre les mots. */
async function speakDeviceWords(text: string, voiceURI: string | undefined, id: number): Promise<void> {
  for (const w of text.trim().split(/\s+/)) {
    if (playId !== id) return
    await speakDevice(w, 0.8, voiceURI)
    if (playId !== id) return
    await new Promise((r) => setTimeout(r, 180))
  }
}

function speakDevice(text: string, rate: number, voiceURI?: string): Promise<void> {
  return new Promise((resolve) => {
    if (typeof speechSynthesis === 'undefined') return resolve()
    const list = ptVoices()
    const voice = list.find((v) => v.voiceURI === voiceURI) ?? list[0]
    const u = new SpeechSynthesisUtterance(text)
    u.lang = 'pt-PT'
    if (voice) u.voice = voice
    // La voix de l'appareil est déjà un peu lente ; on ralentit moins fort.
    u.rate = rate < 1 ? Math.max(0.5, rate) : 1
    u.onend = () => resolve()
    u.onerror = () => resolve()
    // iOS met parfois la synthèse en pause : on la relance.
    if (speechSynthesis.paused) speechSynthesis.resume()
    speechSynthesis.speak(u)
    // Sécurité : certains iPhone ne déclenchent jamais onend.
    setTimeout(resolve, 1500 + text.length * 120)
  })
}
