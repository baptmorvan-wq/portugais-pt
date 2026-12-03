// Mode hors ligne : téléchargement de l'app et de tout l'audio dans le cache du navigateur.
// Le service worker (public/sw.js) sert ensuite ces fichiers sans réseau.

const APP = 'fala-app'
const AUDIO = 'fala-audio'
const base = () => new URL(import.meta.env.BASE_URL, location.href).href

export function offlineSupported(): boolean {
  return typeof caches !== 'undefined' && typeof navigator !== 'undefined' && 'serviceWorker' in navigator
}

export interface OfflineStatus {
  /** La coquille de l'app (pages, données, animations) est en cache. */
  app: boolean
  audioCached: number
  audioTotal: number
}

async function audioList(): Promise<string[]> {
  try {
    const r = await fetch(base() + 'audio/index.json')
    return r.ok ? ((await r.json()) as string[]) : []
  } catch {
    return []
  }
}

const audioUrl = (h: string) => `${base()}audio/${h}.mp3`

export async function offlineStatus(): Promise<OfflineStatus> {
  if (!offlineSupported()) return { app: false, audioCached: 0, audioTotal: 0 }
  const [list, app, audio] = await Promise.all([audioList(), caches.open(APP), caches.open(AUDIO)])
  const app_ok = !!(await app.match(base() + 'precache.json'))
  const keys = new Set((await audio.keys()).map((r) => r.url))
  return { app: app_ok, audioCached: list.filter((h) => keys.has(audioUrl(h))).length, audioTotal: list.length }
}

export interface Progress {
  done: number
  total: number
  failed: number
}

/** Télécharge l'app puis tout l'audio manquant. Reprend là où il s'était arrêté. */
export async function downloadOffline(onProgress: (p: Progress) => void, signal?: AbortSignal): Promise<Progress> {
  if (!offlineSupported()) throw new Error('Ce navigateur ne permet pas le mode hors ligne.')
  if (navigator.onLine === false) throw new Error('Pas de connexion : connecte-toi pour télécharger.')
  try {
    await navigator.storage?.persist?.()
  } catch {
    /* facultatif */
  }

  // 1. La coquille de l'app (quelques centaines de Ko).
  const app = await caches.open(APP)
  const pre = await fetch(base() + 'precache.json', { cache: 'reload' })
  if (!pre.ok) throw new Error('Impossible de récupérer la liste des fichiers de l’app.')
  const { files } = (await pre.clone().json()) as { files: string[] }
  const shell = ['', ...files]

  // 2. L'audio.
  const list = await audioList()
  const audio = await caches.open(AUDIO)
  const have = new Set((await audio.keys()).map((r) => r.url))
  const todo = list.map(audioUrl).filter((u) => !have.has(u))

  const total = shell.length + list.length
  const p: Progress = { done: list.length - todo.length, total, failed: 0 }
  onProgress({ ...p })

  // La coquille d'abord, en tout ou rien : une page neuve sans ses fichiers casserait le hors ligne.
  const got: [string, Response][] = []
  let shellOk = true
  const shellQueue = [...shell]
  await Promise.all(
    Array.from({ length: 6 }, async () => {
      for (let f = shellQueue.shift(); f !== undefined; f = shellQueue.shift()) {
        if (signal?.aborted) return
        try {
          const r = await fetch(base() + f, { cache: 'reload' })
          if (r.ok) got.push([base() + f, r])
          else shellOk = false
        } catch {
          shellOk = false
        }
        p.done++
        onProgress({ ...p })
      }
    }),
  )
  if (shellOk && !signal?.aborted) {
    for (const [u, r] of got) await app.put(u, r)
    await app.put(base() + 'precache.json', pre)
  } else p.failed += shell.length - got.length || 1

  // Puis l'audio, fichier par fichier (ce qui est téléchargé reste, même si on coupe en route).
  const one = async (url: string) => {
    if (signal?.aborted) return
    try {
      const r = await fetch(url, { cache: 'reload' })
      if (r.ok) await audio.put(url, r)
      else p.failed++
    } catch {
      p.failed++
    }
    p.done++
    onProgress({ ...p })
  }
  // Quelques téléchargements en parallèle, pas plus, pour rester gentil avec le téléphone.
  const queue = [...todo]
  const workers = Array.from({ length: 6 }, async () => {
    for (let u = queue.shift(); u; u = queue.shift()) {
      if (signal?.aborted) break
      await one(u)
    }
  })
  await Promise.all(workers)
  try {
    localStorage.setItem(WANTED, new Date().toISOString())
  } catch {
    /* rien */
  }
  return p
}

/** Libère la place prise par l'audio téléchargé (et arrête la mise à jour automatique). */
export async function clearOfflineAudio(): Promise<void> {
  try {
    localStorage.removeItem(WANTED)
  } catch {
    /* rien */
  }
  if (offlineSupported()) await caches.delete(AUDIO)
}

// ---------- Hors ligne « toujours prêt » ----------
// Une fois le hors ligne téléchargé, l'app le garde complet toute seule : à chaque ouverture
// avec du réseau, à chaque retour du réseau et après chaque nouvelle version, elle récupère en
// silence ce qui manque (nouveaux mots, nouveaux fichiers de l'app).
const WANTED = 'fala.offlineAt'

export function offlineWanted(): boolean {
  try {
    return !!localStorage.getItem(WANTED)
  } catch {
    return false
  }
}

let refreshing: Promise<Progress | null> | null = null
const subs = new Set<() => void>()
export function subscribeOffline(f: () => void) {
  subs.add(f)
  return () => {
    subs.delete(f)
  }
}
let lastAuto: { at: string; fetched: number; failed: number } | null = null
export function lastAutoRefresh() {
  return lastAuto
}

/** Complète le hors ligne si besoin. Ne fait rien si l'utilisateur ne l'a jamais téléchargé. */
export function keepOfflineFresh(): Promise<Progress | null> {
  if (!offlineSupported() || !offlineWanted() || navigator.onLine === false) return Promise.resolve(null)
  if (!refreshing)
    refreshing = (async () => {
      const st = await offlineStatus()
      // Liste audio injoignable (réseau fantôme) : on réessaiera plus tard.
      if (st.audioTotal === 0) return null
      const built = await currentBuild()
      if (st.app && st.audioCached >= st.audioTotal && built.cached && built.cached === built.online) return null
      const p = await downloadOffline(() => undefined)
      lastAuto = { at: new Date().toISOString(), fetched: p.total, failed: p.failed }
      return p
    })()
      .catch(() => null)
      .finally(() => {
        refreshing = null
        subs.forEach((f) => f())
      })
  return refreshing
}

/** Date de la version en cache et de celle en ligne (pour savoir si l'app a changé). */
async function currentBuild(): Promise<{ cached: string | null; online: string | null }> {
  const read = async (r: Response | undefined | null) => {
    try {
      return r && r.ok ? (((await r.json()) as { builtAt?: string }).builtAt ?? null) : null
    } catch {
      return null
    }
  }
  const app = await caches.open(APP)
  const cached = await read(await app.match(base() + 'precache.json'))
  const online = await read(await fetch(base() + 'precache.json', { cache: 'no-store' }).catch(() => null))
  return { cached, online }
}

let started = false
/** À appeler une fois au démarrage de l'app. */
export function startOfflineKeeper() {
  if (started || !offlineSupported()) return
  started = true
  const run = () => void keepOfflineFresh()
  setTimeout(run, 4000)
  window.addEventListener('online', () => setTimeout(run, 2000))
  navigator.serviceWorker?.addEventListener?.('controllerchange', () => setTimeout(run, 2000))
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') setTimeout(run, 1500)
  })
}

/** Taille approximative occupée par l'app sur l'appareil (si le navigateur la donne). */
export async function usedSpaceMB(): Promise<number | null> {
  try {
    const e = await navigator.storage?.estimate?.()
    return e?.usage ? Math.round(e.usage / 1048576) : null
  } catch {
    return null
  }
}
