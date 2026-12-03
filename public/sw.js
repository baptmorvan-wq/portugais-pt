// Service worker de Fala : l'app fonctionne hors ligne.
// - Coquille de l'app (HTML, JS, CSS, données, animations, sons) : mise en cache à l'installation,
//   d'après precache.json généré au moment de la compilation.
// - Fichiers versionnés (assets/…) : cache d'abord.
// - Page et données : réseau d'abord (3 s max), cache en secours, pour avoir le contenu à jour.
// - Audio : cache d'abord dans un cache à part, conservé d'une version à l'autre ;
//   rempli au fil de l'écoute ou d'un coup par le bouton « Télécharger pour le hors ligne ».
// Remplacé à chaque publication : un service worker différent force la remise à jour du cache.
const BUILD = '__BUILD__'
const APP = 'fala-app'
const AUDIO = 'fala-audio'
const KEEP = [APP, AUDIO]
const BASE = new URL(self.registration.scope).pathname

const rel = (url) => {
  const p = new URL(url).pathname
  return p.startsWith(BASE) ? p.slice(BASE.length) : p
}

async function precacheList() {
  const res = await fetch(BASE + 'precache.json', { cache: 'reload' })
  if (!res.ok) throw new Error('precache.json ' + res.status)
  const list = await res.json()
  return { res, files: ['', ...list.files] }
}

async function precache() {
  const { res, files } = await precacheList()
  const cache = await caches.open(APP)
  // Un fichier qui échoue ne doit pas bloquer les autres.
  await Promise.all(
    files.map(async (f) => {
      try {
        const r = await fetch(BASE + f, { cache: 'reload' })
        if (r.ok) await cache.put(BASE + f, r)
      } catch {
        /* réseau capricieux : on réessaiera à la prochaine installation */
      }
    }),
  )
  await cache.put(BASE + 'precache.json', res)
  // Nettoyage des anciens fichiers versionnés qui ne servent plus.
  const keep = new Set(files.map((f) => BASE + f))
  for (const req of await cache.keys()) {
    const p = new URL(req.url).pathname
    if (!keep.has(p)) await cache.delete(req)
  }
}

self.addEventListener('install', (e) => {
  e.waitUntil(precache().catch(() => undefined).then(() => self.skipWaiting()))
})

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => !KEEP.includes(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('message', (e) => {
  if (e.data === 'precache') e.waitUntil(precache().catch(() => undefined))
  if (e.data === 'version') e.source?.postMessage({ build: BUILD })
})

function timeout(ms) {
  return new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))
}

async function networkFirst(req, key) {
  const cache = await caches.open(APP)
  try {
    const res = await Promise.race([fetch(req), timeout(3000)])
    if (res.ok) await cache.put(key, res.clone())
    return res
  } catch {
    const hit = await cache.match(key)
    if (hit) return hit
    return Response.error()
  }
}

/** Safari lit l'audio par morceaux (en-tête Range) : on découpe la réponse en cache. */
async function rangeResponse(req, full) {
  const range = req.headers.get('range')
  if (!range) return full
  const buf = await full.arrayBuffer()
  const m = /bytes=(\d*)-(\d*)/.exec(range)
  let start = m && m[1] ? Number(m[1]) : 0
  let end = m && m[2] ? Number(m[2]) : buf.byteLength - 1
  if (m && !m[1] && m[2]) {
    start = Math.max(0, buf.byteLength - Number(m[2]))
    end = buf.byteLength - 1
  }
  end = Math.min(end, buf.byteLength - 1)
  return new Response(buf.slice(start, end + 1), {
    status: 206,
    headers: {
      'Content-Type': full.headers.get('Content-Type') || 'audio/mpeg',
      'Content-Range': `bytes ${start}-${end}/${buf.byteLength}`,
      'Content-Length': String(end - start + 1),
      'Accept-Ranges': 'bytes',
    },
  })
}

async function audioFirst(req) {
  const cache = await caches.open(AUDIO)
  const key = req.url.split('?')[0]
  let hit = await cache.match(key)
  if (!hit) {
    // On télécharge le fichier entier (sans Range) pour pouvoir le garder.
    const res = await fetch(key)
    if (!res.ok) return res
    await cache.put(key, res.clone())
    hit = res
  }
  return rangeResponse(req, hit)
}

async function cacheFirst(req, cacheName) {
  const cache = await caches.open(cacheName)
  const hit = await cache.match(req, { ignoreSearch: true })
  if (hit) return hit
  const res = await fetch(req)
  if (res.ok) await cache.put(req, res.clone())
  return res
}

self.addEventListener('fetch', (e) => {
  const req = e.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== location.origin || !url.pathname.startsWith(BASE)) return
  const path = rel(req.url)

  if (req.mode === 'navigate') {
    e.respondWith(networkFirst(req, BASE))
    return
  }
  if (path.startsWith('audio/') && path.endsWith('.mp3')) {
    e.respondWith(audioFirst(req).catch(() => Response.error()))
    return
  }
  if (path.startsWith('data/') || path === 'audio/index.json' || path === 'precache.json' || path === 'manifest.webmanifest') {
    e.respondWith(networkFirst(req, BASE + path))
    return
  }
  e.respondWith(cacheFirst(req, APP).catch(() => caches.match(req).then((r) => r || Response.error())))
})
