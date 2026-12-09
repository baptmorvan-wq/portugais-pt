// Service worker de Fala : l'app fonctionne hors ligne.
// - Coquille de l'app (HTML, JS, CSS, données, animations, sons) : mise en cache à l'installation,
//   d'après precache.json généré au moment de la compilation.
// - Fichiers versionnés (assets/…) : cache d'abord.
// - Page : depuis le cache (ouverture instantanée, même avec un réseau qui rame). La nouvelle
//   version arrive avec le nouveau service worker, qui la télécharge en entier en arrière-plan.
// - Données : cache d'abord, rafraîchies en arrière-plan pour la fois suivante.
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
  const list = await res.clone().json()
  return { res, files: ['', ...list.files] }
}

async function precache() {
  const { res, files } = await precacheList()
  const cache = await caches.open(APP)
  // Tout ou rien : on télécharge d'abord tous les fichiers de la nouvelle version. S'il en manque
  // un (réseau coupé en route), on garde l'ancienne version complète, qui marche hors ligne,
  // et l'installation sera retentée à la prochaine ouverture.
  const got = await Promise.all(
    files.map(async (f) => {
      const r = await fetch(BASE + f, { cache: 'reload' })
      if (!r.ok) throw new Error(f + ' ' + r.status)
      return [BASE + f, r]
    }),
  )
  for (const [url, r] of got) await cache.put(url, r)
  await cache.put(BASE + 'precache.json', res)
  // Nettoyage des anciens fichiers versionnés qui ne servent plus.
  const keep = new Set(files.map((f) => BASE + f))
  for (const req of await cache.keys()) {
    const p = new URL(req.url).pathname
    if (!keep.has(p)) await cache.delete(req)
  }
}

self.addEventListener('install', (e) => {
  // Si le téléchargement échoue, l'installation échoue : l'ancienne version reste en place.
  e.waitUntil(precache().then(() => self.skipWaiting()))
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

async function networkFirst(req, key, store = true) {
  const cache = await caches.open(APP)
  try {
    const res = await Promise.race([fetch(req), timeout(3000)])
    if (store && res.ok) await cache.put(key, res.clone())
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

/** Page : la copie complète de la version en cache, sinon le réseau. Jamais d'attente réseau. */
async function pageFirst(req, key) {
  const hit = await (await caches.open(APP)).match(key)
  if (hit) return hit
  return networkFirst(req, key, false)
}

/** Cache tout de suite, puis mise à jour silencieuse pour la prochaine ouverture. */
async function staleWhileRevalidate(e, key) {
  const cache = await caches.open(APP)
  const hit = await cache.match(key)
  const update = fetch(e.request)
    .then((res) => (res.ok ? cache.put(key, res.clone()).then(() => res) : res))
  if (hit) {
    e.waitUntil(update.catch(() => undefined))
    return hit
  }
  return update.catch(() => Response.error())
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

  // La page et la liste des fichiers ne sont mises en cache qu'avec toute leur version (precache),
  // jamais seules : une page neuve qui pointerait vers des fichiers absents casserait le hors ligne.
  if (req.mode === 'navigate' || path === '' || path === 'index.html') {
    e.respondWith(pageFirst(req, BASE))
    return
  }
  if (path === 'precache.json') {
    e.respondWith(networkFirst(req, BASE + path, false))
    return
  }
  if (path.startsWith('audio/') && path.endsWith('.mp3')) {
    e.respondWith(audioFirst(req).catch(() => Response.error()))
    return
  }
  if (path.startsWith('data/') || path === 'audio/index.json' || path === 'audio/slow.json' || path === 'audio/piper.json' || path === 'manifest.webmanifest') {
    e.respondWith(staleWhileRevalidate(e, BASE + path))
    return
  }
  e.respondWith(cacheFirst(req, APP).catch(() => caches.match(req).then((r) => r || Response.error())))
})
