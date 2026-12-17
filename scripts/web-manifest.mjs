// Fiche d'identité d'une version web de l'app iPhone : date, empreinte du code natif, empreinte de chaque fichier.
// Utilisée pour mettre à jour l'app iPhone sans la réinstaller (src/platform/update.ts) :
//   node scripts/web-manifest.mjs dist   → écrit dist/fala-build.json et dist/fala-version.json
import { createHash } from 'node:crypto'
import { execSync } from 'node:child_process'
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'

const dir = process.argv[2] ?? 'dist'
const sh = (cmd) => {
  try {
    return execSync(cmd, { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()
  } catch {
    return ''
  }
}

/** Empreinte de tout ce qui demande de réinstaller l'app : dossier ios/, réglages Capacitor, versions des plugins natifs. */
export function nativeHash() {
  const lock = JSON.parse(readFileSync('package-lock.json', 'utf8'))
  const plugins = Object.entries(lock.packages ?? {})
    .filter(([k]) => k.startsWith('node_modules/@capacitor/') && k !== 'node_modules/@capacitor/cli')
    .map(([k, v]) => `${k}@${v.version}`)
    .sort()
  const parts = [sh('git rev-parse HEAD:ios') || 'sans-git', readFileSync('capacitor.config.json', 'utf8'), ...plugins]
  return createHash('sha1').update(parts.join('\n')).digest('hex').slice(0, 12)
}

const files = {}
const walk = (d) => {
  for (const name of readdirSync(d).sort()) {
    const p = join(d, name)
    if (statSync(p).isDirectory()) walk(p)
    else {
      const rel = relative(dir, p).split('\\').join('/')
      if (rel === 'fala-build.json' || rel === 'fala-version.json') continue
      files[rel] = createHash('sha1').update(readFileSync(p)).digest('hex').slice(0, 10)
    }
  }
}
walk(dir)

const time = Number(sh('git log -1 --format=%ct')) || Math.floor(Date.now() / 1000)
const version = {
  /** Date du commit (secondes) : une version plus récente a un nombre plus grand. */
  time,
  sha: sh('git rev-parse --short HEAD') || 'local',
  native: nativeHash(),
}
writeFileSync(join(dir, 'fala-build.json'), JSON.stringify({ ...version, files }))
writeFileSync(join(dir, 'fala-version.json'), JSON.stringify(version))
console.log(`fala-build.json : ${Object.keys(files).length} fichiers, version ${version.sha} (${time}), natif ${version.native}`)
