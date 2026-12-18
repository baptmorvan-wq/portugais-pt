import react from '@vitejs/plugin-react'
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { defineConfig, type Plugin } from 'vite'

/** Liste des fichiers de l'app à garder pour le hors ligne (sans l'audio, téléchargé à part). */
function precacheList(): Plugin {
  let outDir = 'dist'
  return {
    name: 'fala-precache',
    apply: 'build',
    configResolved(c) {
      outDir = c.build.outDir
    },
    closeBundle() {
      const files: string[] = []
      const walk = (dir: string) => {
        for (const name of readdirSync(dir)) {
          const p = join(dir, name)
          if (statSync(p).isDirectory()) walk(p)
          else files.push(relative(outDir, p).split('\\').join('/'))
        }
      }
      walk(outDir)
      const keep = files.filter((f) => !(f.startsWith('audio/') && f.endsWith('.mp3')) && f !== 'sw.js' && f !== 'precache.json').sort()
      const builtAt = new Date().toISOString()
      writeFileSync(join(outDir, 'precache.json'), JSON.stringify({ builtAt, files: keep }))
      // Le service worker porte la date de publication : iOS le voit changer et recharge tout le cache
      // (sinon un fichier corrigé au même nom, comme un son, resterait l'ancien sur le téléphone).
      const sw = join(outDir, 'sw.js')
      if (existsSync(sw)) writeFileSync(sw, readFileSync(sw, 'utf8').replace('__BUILD__', builtAt))
    },
  }
}

// Numéro de version affiché sur l'accueil (« V1.0.0 ») : celui de package.json.
const version = (JSON.parse(readFileSync('package.json', 'utf8')) as { version: string }).version

// BASE_PATH est fourni par la publication GitHub Pages (/portugais-pt/).
export default defineConfig({
  base: process.env.BASE_PATH ?? './',
  plugins: [react(), precacheList()],
  define: { __APP_VERSION__: JSON.stringify(version) },
  test: {
    environment: 'jsdom',
    include: ['tests/unit/**/*.test.ts'],
  },
} as never)
