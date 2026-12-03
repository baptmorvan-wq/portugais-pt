// Petit serveur statique pour les tests hors ligne : sert dist-pages/ sous /portugais-pt/,
// comme GitHub Pages, avec de faux fichiers audio (les vrais MP3 sont générés en publication).
// On peut l'arrêter pour simuler une vraie coupure de réseau.
import { createServer, type Server } from 'node:http'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { hashText } from '../../src/core/text'

export const BASE = '/portugais-pt/'
export const DIST = join(process.cwd(), 'dist-pages')

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.mp3': 'audio/mpeg',
}

export interface TestServer {
  url: string
  hits: string[]
  /** Simule une nouvelle publication (le service worker et la liste des fichiers changent). */
  setVersion: (v: string) => void
  /** Simule de nouveaux enregistrements audio publiés. */
  setAudio: (list: string[]) => void
  close: () => Promise<void>
}

export function audioHashes(limit = Infinity): string[] {
  const texts = JSON.parse(readFileSync(join(process.cwd(), 'content/tts_texts.json'), 'utf8')) as string[]
  return [...new Set(texts.slice(0, limit).map(hashText))]
}

export async function startServer(port: number, initialAudio: string[], initialVersion?: string): Promise<TestServer> {
  const fakeMp3 = readFileSync(join(process.cwd(), 'public/sfx/tap.mp3'))
  let audio = initialAudio
  let audioSet = new Set(audio)
  const built = (JSON.parse(readFileSync(join(DIST, 'precache.json'), 'utf8')) as { builtAt: string }).builtAt
  let version = initialVersion ?? built
  const hits: string[] = []
  const srv: Server = createServer((req, res) => {
    const path = decodeURIComponent((req.url ?? '/').split('?')[0])
    hits.push(path)
    if (!path.startsWith(BASE)) {
      res.writeHead(404).end()
      return
    }
    const rel = path.slice(BASE.length)
    if (rel === 'audio/index.json') {
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-cache' }).end(JSON.stringify(audio))
      return
    }
    const m = /^audio\/([0-9a-f]{8})\.mp3$/.exec(rel)
    if (m) {
      if (!audioSet.has(m[1])) res.writeHead(404).end()
      else res.writeHead(200, { 'Content-Type': 'audio/mpeg', 'Content-Length': fakeMp3.length }).end(fakeMp3)
      return
    }
    let file = normalize(join(DIST, rel || 'index.html'))
    if (!file.startsWith(DIST)) {
      res.writeHead(403).end()
      return
    }
    if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html')
    if (!existsSync(file)) {
      res.writeHead(404).end()
      return
    }
    let body: Buffer | string = readFileSync(file)
    if (rel === 'sw.js' || rel === 'precache.json') body = body.toString('utf8').split(built).join(version)
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache' }).end(body)
  })
  await new Promise<void>((r) => srv.listen(port, '127.0.0.1', r))
  return {
    url: `http://localhost:${port}${BASE}`,
    hits,
    setVersion: (v) => {
      version = v
    },
    setAudio: (list) => {
      audio = list
      audioSet = new Set(list)
    },
    close: () =>
      new Promise<void>((r) => {
        srv.closeAllConnections()
        srv.close(() => r())
      }),
  }
}
