// Un seul accès au micro, gardé ouvert et réutilisé.
// Sur iPhone (app sur l'écran d'accueil), Safari redemande l'autorisation chaque fois qu'on rouvre
// le micro après plus d'une minute sans l'utiliser. Tant qu'une capture reste ouverte, il ne
// redemande pas : on garde donc le même flux (mis en sourdine entre deux usages) tant que l'app
// est au premier plan, et on le ferme après un long moment sans s'en servir.
//
// Session audio d'iOS : pendant qu'on écoute, elle doit être en « lecture + enregistrement ».
// Mais si on la laisse ainsi, l'iPhone joue ensuite les sons par l'écouteur du haut (très faible,
// on croit qu'il n'y a plus de son) et peut bloquer les sons de l'app. On la remet donc en
// « lecture » dès que plus personne n'écoute, puis on réveille les sons (voir feedback.ts).

import { registerPlugin } from '@capacitor/core'
import { isNativeApp } from './native'

const KEEP_MS = 15 * 60 * 1000

// App iPhone : session audio réglée côté iOS (ios/App/App/AppDelegate.swift, FalaAudioPlugin).
const FalaAudio = registerPlugin<{ playback(): Promise<{ changed: boolean }>; capturing(o: { on: boolean }): Promise<void> }>('FalaAudio')
function nativeAudioPlugin(): boolean {
  const cap = (globalThis as { Capacitor?: { isPluginAvailable?: (n: string) => boolean } }).Capacitor
  return isNativeApp() && !!cap?.isPluginAvailable?.('FalaAudio')
}

/**
 * App iPhone : remet la session audio en « lecture » (volume des médias). Pendant le micro, iOS la
 * passe en mode « appel » (lecture + enregistrement, réduction d'écho) qui a son PROPRE volume, bien
 * plus fort : une voix lancée avant le retour en lecture part très fort puis retombe (retour de
 * Baptiste, 18/12). Résout « true » si la session était encore en mode appel.
 */
async function forcePlayback(): Promise<boolean> {
  if (capturing || !nativeAudioPlugin()) return false
  try {
    const r = await Promise.race([FalaAudio.playback(), new Promise<null>((res) => setTimeout(() => res(null), 600))])
    return !!r?.changed
  } catch {
    return false
  }
}

let stream: MediaStream | null = null
let pending: Promise<MediaStream> | null = null
let idle: ReturnType<typeof setTimeout> | undefined
let users = 0
/** Écoutes en cours (micro partagé ou reconnaissance vocale). */
let capturing = 0
const restoredListeners = new Set<() => void>()

type AudioSessionNav = { audioSession?: { type: string } }
function setAudioSession(type: string) {
  try {
    const nav = navigator as unknown as AudioSessionNav
    if (nav.audioSession && nav.audioSession.type !== type) nav.audioSession.type = type
  } catch {
    /* rien */
  }
}

/** Vrai tant que quelque chose écoute le micro. */
export function captureActive(): boolean {
  return capturing > 0
}

/** Appelé chaque fois que la session audio repasse en « lecture » après une écoute. */
export function onPlaybackRestored(cb: () => void): () => void {
  restoredListeners.add(cb)
  return () => restoredListeners.delete(cb)
}

/** Début d'une écoute : session audio en lecture + enregistrement. */
export function beginCapture() {
  capturing++
  // App iPhone : le côté natif doit savoir qu'on écoute (sinon il remet la lecture et coupe le micro).
  if (capturing === 1) tellNative(true)
  setAudioSession('play-and-record')
}

/** App iPhone : début / fin d'écoute. Hors écoute, iOS garde la session en « lecture » quoi que fasse WebKit. */
function tellNative(on: boolean) {
  if (!nativeAudioPlugin()) return
  void FalaAudio.capturing({ on }).catch(() => undefined)
}

/** Fin d'une écoute : dès que plus rien n'écoute, on rend le son normal (haut-parleur). */
let lastEnd = 0
/** Moment où la dernière écoute s'est terminée (0 : jamais). */
export function lastCaptureEnd(): number {
  return lastEnd
}

function notifyRestored() {
  restoredListeners.forEach((cb) => {
    try {
      cb()
    } catch {
      /* rien */
    }
  })
}

export function endCapture() {
  capturing = Math.max(0, capturing - 1)
  if (capturing) return
  lastEnd = Date.now()
  tellNative(false)
  setAudioSession('playback')
  notifyRestored()
  // iOS met un moment à rendre le haut-parleur : un réveil tout de suite peut tomber trop tôt
  // (sons de validation muets après le micro). On réveille une seconde fois un peu plus tard.
  setTimeout(() => {
    if (capturing) return
    setAudioSession('playback')
    void forcePlayback()
    notifyRestored()
  }, 700)
}

function alive(s: MediaStream | null): boolean {
  // Un flux « muted » a été coupé par iOS (appel, autre app, session audio…) : il n'enregistre plus rien.
  return !!s && s.getAudioTracks().some((t) => t.readyState === 'live' && !t.muted)
}

/** Coupe vraiment le micro (le voyant orange s'éteint). */
export function closeMic() {
  clearTimeout(idle)
  // Le micro était encore ouvert : iOS va quitter le mode « appel », on attendra avant une voix.
  if (stream) lastEnd = Date.now()
  stream?.getTracks().forEach((t) => t.stop())
  stream = null
  if (users) {
    users = 0
    capturing = 0
    endCapture()
  }
}

/** Ouvre (ou réutilise) le micro. À rendre avec releaseMic() après usage. */
export async function acquireMic(): Promise<MediaStream> {
  clearTimeout(idle)
  beginCapture()
  if (!alive(stream)) {
    stream?.getTracks().forEach((t) => t.stop())
    stream = null
    pending ??= navigator.mediaDevices
      .getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
      .finally(() => {
        pending = null
      })
    try {
      stream = await pending
    } catch (e) {
      endCapture()
      throw e
    }
  }
  users++
  const s = stream as MediaStream
  s.getAudioTracks().forEach((t) => (t.enabled = true))
  return s
}

/**
 * Une voix va jouer : on ferme vraiment le micro s'il ne sert plus. Sur iPhone, un micro resté
 * ouvert (même en sourdine) garde l'audio en mode « appel » : voix lointaine, étouffée, et lente
 * à démarrer (retour de Baptiste, 09/12). Le son passe avant le confort de ne pas redemander.
 */
export function closeIdleMic() {
  if (!users && !capturing && stream) closeMic()
}

/** Fin d'usage : le micro passe en sourdine mais reste ouvert un moment. */
export function releaseMic() {
  if (!users) return
  users--
  endCapture()
  if (users || !stream) return
  // App iPhone : l'autorisation du micro est donnée une fois pour toutes (rien à redemander). On le
  // ferme donc tout de suite : un micro ouvert, même en sourdine, garde le son en mode « appel ».
  if (isNativeApp()) return closeMic()
  stream.getAudioTracks().forEach((t) => (t.enabled = false))
  clearTimeout(idle)
  idle = setTimeout(closeMic, KEEP_MS)
}

/**
 * À attendre avant de lancer une voix : ferme le micro s'il ne sert plus, puis laisse à l'iPhone le
 * temps de quitter le mode « appel » (sinon la voix part très fort, puis le volume retombe).
 */
export async function readyToPlay(): Promise<void> {
  closeIdleMic()
  const since = Date.now() - lastEnd
  if (nativeAudioPlugin()) {
    // Avant CHAQUE voix (WebKit peut repasser en mode appel bien après le micro) : retour en lecture.
    // iOS dit lui-même si la session était encore en mode appel : on laisse le son se poser.
    const changed = await forcePlayback()
    if (changed) await new Promise((r) => setTimeout(r, 250))
    else if (since < 450) await new Promise((r) => setTimeout(r, 450 - since))
    return
  }
  if (!lastEnd || since > 4000) return
  // Sans réglage natif (navigateur, ou app iPhone pas encore réinstallée) : on attend un peu plus.
  const wait = (isNativeApp() ? 900 : 450) - since
  if (wait > 0) await new Promise((r) => setTimeout(r, wait))
}

if (typeof document !== 'undefined') {
  // App mise en arrière-plan : on libère le micro (iOS le coupe de toute façon).
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && !users) closeMic()
  })
}
