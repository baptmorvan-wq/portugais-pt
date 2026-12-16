// Mises à jour de l'app iPhone sans la réinstaller.
//
// À chaque publication, le site met en ligne la version web de l'app iPhone (ios-web/) avec sa fiche
// fala-build.json (empreinte de chaque fichier). L'app compare avec ce qu'elle a déjà, télécharge
// seulement ce qui a changé, puis passe à la nouvelle version au prochain retour dans l'app (ou au
// prochain lancement). Tout reste sur le téléphone : hors ligne, rien ne change.
//
// Le code natif (widgets, notifications, vibrations…) ne peut pas se mettre à jour ainsi : quand il
// change, la fiche porte une autre empreinte « native » et l'app propose de réinstaller avec AltStore.
import { registerPlugin } from '@capacitor/core'
import { isNativeApp } from './native'

export const SITE = 'https://baptmorvan-wq.github.io/portugais-pt/'
export const IPA_URL = 'https://github.com/baptmorvan-wq/portugais-pt/releases/download/iphone/Fala.ipa'
export const ALTSTORE_URL = 'altstore://install?url=' + encodeURIComponent(IPA_URL)

export interface BuildInfo {
  /** date du commit (secondes) */
  time: number
  sha: string
  /** empreinte du code natif */
  native: string
}
export interface BuildManifest extends BuildInfo {
  files: Record<string, string>
}
export interface StageFile {
  p: string
  h: string
  u: string
}

interface NativeInfo {
  bundled: string | null
  active: string | null
  activeBuild: string | null
  pending: string | null
  bad: string[]
  rolledBack: string | null
}
interface FalaUpdatePlugin {
  info(): Promise<NativeInfo>
  stage(o: { version: string; files: StageFile[]; keep: string[] }): Promise<{ ok: boolean }>
  apply(): Promise<{ applied: boolean }>
  ready(): Promise<void>
}

const FalaUpdate = registerPlugin<FalaUpdatePlugin>('FalaUpdate')

export const versionId = (b: BuildInfo) => `${b.time}-${b.sha}`
const versionTime = (id: string | null) => (id ? Number(id.split('-')[0]) || 0 : 0)

/** Adresse d'un fichier de la version en ligne. Les voix sont celles du site (mêmes fichiers). */
export function fileUrl(path: string, site = SITE): string {
  const enc = path.split('/').map(encodeURIComponent).join('/')
  return path.startsWith('audio/') && path.endsWith('.mp3') ? site + enc : site + 'ios-web/' + enc
}

/**
 * Ce qu'il faut pour passer à la version en ligne : les fichiers identiques à l'app installée ne sont pas
 * repris (servis depuis l'app), ceux déjà présents dans la mise à jour en service sont copiés, le reste
 * est téléchargé.
 */
export function planUpdate(remote: BuildManifest, bundled: BuildManifest, current: BuildManifest | null, site = SITE) {
  const download: StageFile[] = []
  const keep: string[] = []
  for (const [p, h] of Object.entries(remote.files)) {
    if (bundled.files[p] === h) continue
    if (current && current.files[p] === h) keep.push(p)
    else download.push({ p, h, u: fileUrl(p, site) })
  }
  // La fiche elle-même fait partie de la mise à jour (elle dit quelle version est en service).
  download.push({ p: 'fala-build.json', h: '', u: site + 'ios-web/fala-build.json' })
  return { download, keep }
}

export type UpdateState =
  | { kind: 'unsupported' }
  | { kind: 'idle' | 'checking' | 'uptodate' | 'offline' }
  | { kind: 'downloading'; files: number }
  | { kind: 'ready'; version: BuildInfo }
  | { kind: 'reinstall'; version: BuildInfo }
  | { kind: 'error'; message: string }

export interface UpdateSnapshot {
  state: UpdateState
  /** version qui tourne en ce moment */
  running: BuildInfo | null
  /** la dernière mise à jour n'a pas démarré : retour automatique à la version installée */
  rolledBack: boolean
  lastCheck: number
}

const REINSTALL_KEY = 'fala.update.reinstall'
let snap: UpdateSnapshot = { state: { kind: 'idle' }, running: null, rolledBack: false, lastCheck: 0 }
const listeners = new Set<() => void>()
const set = (patch: Partial<UpdateSnapshot>) => {
  snap = { ...snap, ...patch }
  listeners.forEach((l) => l())
}
export const updateSnapshot = () => snap
export function subscribeUpdate(fn: () => void): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

/** Réinstallation proposée (gardée pour l'afficher aussi hors ligne). */
export function reinstallWanted(): BuildInfo | null {
  try {
    return JSON.parse(localStorage.getItem(REINSTALL_KEY) ?? 'null') as BuildInfo | null
  } catch {
    return null
  }
}

async function getJson<T>(url: string): Promise<T> {
  const r = await fetch(url + (url.includes('?') ? '&' : '?') + 't=' + Date.now(), { cache: 'no-store' })
  if (!r.ok) throw new Error(`HTTP ${r.status}`)
  return (await r.json()) as T
}

let busy = false

/** Cherche une nouvelle version et la télécharge. Sans effet hors de l'app iPhone. */
export async function checkForUpdate(): Promise<UpdateState> {
  if (!isNativeApp()) return { kind: 'unsupported' }
  if (busy) return snap.state
  busy = true
  try {
    const info = await FalaUpdate.info()
    if (!info.bundled) {
      set({ state: { kind: 'unsupported' } })
      return snap.state
    }
    const bundled = JSON.parse(info.bundled) as BuildManifest
    const current = info.activeBuild ? (JSON.parse(info.activeBuild) as BuildManifest) : null
    set({ running: current ?? bundled, rolledBack: !!info.rolledBack })
    if (reinstallWanted()?.native === bundled.native) localStorage.removeItem(REINSTALL_KEY)
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      set({ state: { kind: 'offline' } })
      return snap.state
    }
    set({ state: { kind: 'checking' } })
    const remote = await getJson<BuildInfo>(SITE + 'ios-web/fala-version.json')
    set({ lastCheck: Date.now() })
    const id = versionId(remote)
    const newest = Math.max(bundled.time, current?.time ?? 0, versionTime(info.pending))
    if (remote.time <= newest || info.bad.includes(id)) {
      set({ state: info.pending ? { kind: 'ready', version: remote } : { kind: 'uptodate' } })
      return snap.state
    }
    if (remote.native !== bundled.native) {
      localStorage.setItem(REINSTALL_KEY, JSON.stringify(remote))
      set({ state: { kind: 'reinstall', version: remote } })
      return snap.state
    }
    const manifest = await getJson<BuildManifest>(SITE + 'ios-web/fala-build.json')
    if (versionId(manifest) !== id || manifest.native !== bundled.native) throw new Error('version en ligne en cours de publication')
    const plan = planUpdate(manifest, bundled, current)
    set({ state: { kind: 'downloading', files: plan.download.length } })
    await FalaUpdate.stage({ version: id, files: plan.download, keep: plan.keep })
    set({ state: { kind: 'ready', version: manifest } })
    return snap.state
  } catch (e) {
    set({ state: { kind: 'error', message: (e as Error).message ?? String(e) } })
    return snap.state
  } finally {
    busy = false
  }
}

/** Passe tout de suite à la version téléchargée (recharge la page). */
export async function applyUpdate(): Promise<boolean> {
  if (!isNativeApp()) return false
  try {
    return (await FalaUpdate.apply()).applied
  } catch {
    return false
  }
}

/** Ouvre AltStore sur la dernière version de l'app (réinstallation, données gardées). */
export function openReinstall() {
  location.href = ALTSTORE_URL
}

let started = false
/**
 * À appeler une fois l'accueil affiché : confirme que cette version démarre bien, puis cherche les mises à jour
 * (au lancement, puis au retour dans l'app au plus toutes les 30 min). Une version prête est mise en service au
 * retour dans l'app après au moins 2 min d'absence, sur l'accueil (jamais en plein exercice).
 */
export function startUpdates() {
  if (started || !isNativeApp()) return
  started = true
  void FalaUpdate.ready().catch(() => undefined)
  setTimeout(() => void checkForUpdate(), 4000)
  let hiddenAt = 0
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      hiddenAt = Date.now()
      return
    }
    const away = hiddenAt ? Date.now() - hiddenAt : 0
    if (snap.state.kind === 'ready' && away > 2 * 60_000 && document.querySelector('.tabbar')) {
      void applyUpdate()
      return
    }
    if (Date.now() - snap.lastCheck > 30 * 60_000) void checkForUpdate()
  })
}
