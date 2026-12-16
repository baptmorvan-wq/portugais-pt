// Mesure de l'ouverture de l'app, enregistrée sur le téléphone pour pouvoir la vérifier
// (Réglages > À propos) : temps jusqu'aux données, jusqu'à l'accueil, version servie.
import { startUpdates } from './update'

const KEY = 'fala.startup'

export interface StartupTiming {
  at: number
  /** ms depuis le lancement de la page */
  data: number
  home: number
  /** la page venait du service worker (cache) */
  sw: boolean
}

let dataAt = 0
let saved = false

export function markDataReady() {
  if (!dataAt) dataAt = Math.round(performance.now())
}

export function markHomeReady() {
  if (saved) return
  saved = true
  // App iPhone : cette version démarre bien ; on peut chercher la suivante.
  startUpdates()
  const t: StartupTiming = {
    at: Date.now(),
    data: dataAt,
    home: Math.round(performance.now()),
    sw: typeof navigator !== 'undefined' && !!navigator.serviceWorker?.controller,
  }
  try {
    const list = lastStartups()
    localStorage.setItem(KEY, JSON.stringify([t, ...list].slice(0, 5)))
  } catch {
    /* facultatif */
  }
}

export function lastStartups(): StartupTiming[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '[]') as StartupTiming[]
  } catch {
    return []
  }
}

/** Date de publication de la version servie par le service worker. */
export function swBuild(): Promise<string | null> {
  const sw = typeof navigator !== 'undefined' ? navigator.serviceWorker?.controller : null
  if (!sw) return Promise.resolve(null)
  return new Promise((resolve) => {
    const done = (e: MessageEvent) => {
      if (e.data?.build) {
        navigator.serviceWorker.removeEventListener('message', done)
        resolve(e.data.build as string)
      }
    }
    navigator.serviceWorker.addEventListener('message', done)
    sw.postMessage('version')
    setTimeout(() => resolve(null), 1500)
  })
}
