// Un seul accès au micro, gardé ouvert et réutilisé.
// Sur iPhone (app sur l'écran d'accueil), Safari redemande l'autorisation chaque fois qu'on rouvre
// le micro après plus d'une minute sans l'utiliser. Tant qu'une capture reste ouverte, il ne
// redemande pas : on garde donc le même flux (mis en sourdine entre deux usages) tant que l'app
// est au premier plan, et on le ferme après un long moment sans s'en servir.

const KEEP_MS = 15 * 60 * 1000

let stream: MediaStream | null = null
let pending: Promise<MediaStream> | null = null
let idle: ReturnType<typeof setTimeout> | undefined
let users = 0

type AudioSessionNav = { audioSession?: { type: string } }
function setAudioSession(type: string) {
  try {
    const nav = navigator as unknown as AudioSessionNav
    if (nav.audioSession) nav.audioSession.type = type
  } catch {
    /* rien */
  }
}

function alive(s: MediaStream | null): s is MediaStream {
  return !!s && s.getAudioTracks().some((t) => t.readyState === 'live')
}

/** Coupe vraiment le micro (le voyant orange s'éteint). */
export function closeMic() {
  clearTimeout(idle)
  stream?.getTracks().forEach((t) => t.stop())
  stream = null
  users = 0
  setAudioSession('playback')
}

/** Ouvre (ou réutilise) le micro. À rendre avec releaseMic() après usage. */
export async function acquireMic(): Promise<MediaStream> {
  clearTimeout(idle)
  setAudioSession('play-and-record')
  if (!alive(stream)) {
    stream = null
    pending ??= navigator.mediaDevices
      .getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
      .finally(() => {
        pending = null
      })
    try {
      stream = await pending
    } catch (e) {
      if (!users) setAudioSession('playback')
      throw e
    }
  }
  users++
  stream.getAudioTracks().forEach((t) => (t.enabled = true))
  return stream
}

/** Fin d'usage : le micro passe en sourdine mais reste ouvert un moment. */
export function releaseMic() {
  users = Math.max(0, users - 1)
  if (users || !stream) return
  stream.getAudioTracks().forEach((t) => (t.enabled = false))
  clearTimeout(idle)
  idle = setTimeout(closeMic, KEEP_MS)
}

if (typeof document !== 'undefined') {
  // App mise en arrière-plan : on libère le micro (iOS le coupe de toute façon).
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && !users) closeMic()
  })
}
