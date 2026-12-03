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

  const one = async (url: string, cache: Cache) => {
    if (signal?.aborted) return
    try {
      const r = await fetch(url, { cache: 'reload' })
      if (r.ok) await cache.put(url, r)
      else p.failed++
    } catch {
      p.failed++
    }
    p.done++
    onProgress({ ...p })
  }
  // Quelques téléchargements en parallèle, pas plus, pour rester gentil avec le téléphone.
  const queue: [string, Cache][] = [...shell.map((f) => [base() + f, app] as [string, Cache]), ...todo.map((u) => [u, audio] as [string, Cache])]
  const workers = Array.from({ length: 6 }, async () => {
    for (let job = queue.shift(); job; job = queue.shift()) {
      if (signal?.aborted) break
      await one(job[0], job[1])
    }
  })
  await Promise.all(workers)
  if (!signal?.aborted) await app.put(base() + 'precache.json', pre)
  try {
    localStorage.setItem('fala.offlineAt', new Date().toISOString())
  } catch {
    /* rien */
  }
  return p
}

/** Libère la place prise par l'audio téléchargé. */
export async function clearOfflineAudio(): Promise<void> {
  if (offlineSupported()) await caches.delete(AUDIO)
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
