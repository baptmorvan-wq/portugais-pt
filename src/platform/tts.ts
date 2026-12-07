// Audio : fichiers MP3 pré-générés (voix neuronale pt-PT) en priorité,
// sinon synthèse vocale de l'appareil avec une voix pt-PT si elle existe.
import { hashText } from '../core/text'

let audioFiles = new Set<string>()
let current: HTMLAudioElement | null = null
let voices: SpeechSynthesisVoice[] = []

export function setAudioFiles(files: Set<string>) {
  audioFiles = files
}

function loadVoices() {
  if (typeof speechSynthesis === 'undefined') return
  voices = speechSynthesis.getVoices()
}
if (typeof speechSynthesis !== 'undefined') {
  loadVoices()
  speechSynthesis.addEventListener?.('voiceschanged', loadVoices)
}

/** Voix pt-PT de l'appareil (jamais pt-BR). */
export function ptVoices(): SpeechSynthesisVoice[] {
  loadVoices()
  return voices.filter((v) => /^pt[-_]PT$/i.test(v.lang))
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
  if (current) {
    current.pause()
    current = null
  }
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
  const rate = opts.slow ? (opts.slowRate ?? 0.7) : 1
  const h = hashText(text)
  if (audioFiles.has(h)) {
    return new Promise((resolve) => {
      const a = new Audio(`${import.meta.env.BASE_URL}audio/${h}.mp3`)
      a.preservesPitch = true
      a.playbackRate = rate
      current = a
      a.onended = () => resolve()
      let fellBack = false
      const fallback = () => {
        if (fellBack) return
        fellBack = true
        speakDevice(text, rate, opts.voiceURI).then(resolve)
      }
      // Fichier momentanément indisponible : la voix de l'appareil prend le relais cette fois-ci
      // (on ne l'écarte pas pour la suite : le réseau ou le cache peuvent revenir).
      a.onerror = fallback
      // iOS refuse parfois la lecture juste après le micro (le temps de rendre le haut-parleur) :
      // on réessaie une fois avant de passer à la voix de l'appareil.
      a.play().catch(() =>
        setTimeout(() => {
          if (current !== a) return resolve()
          a.play().catch(fallback)
        }, 250),
      )
    })
  }
  return speakDevice(text, rate, opts.voiceURI)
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
