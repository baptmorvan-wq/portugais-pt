// Sauvegarde automatique des progrès, sans rien toucher.
// Tout est sur le téléphone : une app supprimée ou une réinstallation ratée effacerait l'historique.
//
// App iPhone : deux endroits.
//  - Le trousseau d'iOS (plugin FalaBackup) : il SURVIT à la suppression de l'app. Deux copies :
//    « jour » (la dernière) et « semaine » (renouvelée tous les 7 jours, au cas où la dernière serait mauvaise).
//  - Le dossier Documents de l'app (visible dans Fichiers > Sur mon iPhone > Fala > Sauvegardes) :
//    une copie par jour, les 7 derniers jours. Perdu si l'app est supprimée, mais lisible et partageable.
// Site web : une copie par jour dans une base séparée du navigateur (7 jours), contre une fausse manip ou un bug.
//
// Au démarrage, si l'app est vide alors qu'une copie existe, Fala propose de tout remettre.
import Dexie, { type Table } from 'dexie'
import { db } from './db'
import { exportJSON, importJSON } from './backup'
import { isNativeApp } from '../platform/native'

export type BackupPlace = 'trousseau' | 'fichiers' | 'navigateur'

export interface BackupMeta {
  /** Identifiant propre à l'endroit (créneau du trousseau, nom de fichier, jour). */
  id: string
  place: BackupPlace
  /** Date de la copie (ms). */
  at: number
  /** Mots appris dans la copie. */
  learned: number
}

export interface BackupStore {
  place: BackupPlace
  /** La copie survit-elle à la suppression de l'app ? */
  survivesDelete: boolean
  list(): Promise<BackupMeta[]>
  read(id: string): Promise<string | null>
  /** Enregistre la copie du jour (et fait le ménage des anciennes). */
  write(json: string, meta: Omit<BackupMeta, 'id' | 'place'>): Promise<void>
}

/** Copies gardées par jour (fichiers et navigateur). */
export const KEEP_DAYS = 7
const WEEK = 7 * 86400000
/** Pas plus d'une copie toutes les 20 minutes (au passage en arrière-plan). */
const MIN_GAP = 20 * 60000

const LAST_KEY = 'fala.autoBackup.last'
const SIG_KEY = 'fala.autoBackup.sig'
const DISMISS_KEY = 'fala.autoBackup.dismissed'

export function dayOf(ms: number): string {
  const d = new Date(ms)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// ---------- Compression (le trousseau préfère les petits contenus) ----------

async function streamBytes(s: ReadableStream<Uint8Array>): Promise<Uint8Array> {
  return new Uint8Array(await new Response(s).arrayBuffer())
}

function toBase64(bytes: Uint8Array): string {
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}

function fromBase64(b64: string): Uint8Array {
  const s = atob(b64)
  const out = new Uint8Array(s.length)
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i)
  return out
}

/** Texte → « gz:<base64> » (ou « raw:<texte> » si la compression n'existe pas). */
export async function pack(text: string): Promise<string> {
  if (typeof CompressionStream === 'undefined') return 'raw:' + text
  const gz = await streamBytes(new Response(new TextEncoder().encode(text)).body!.pipeThrough(new CompressionStream('gzip')))
  return 'gz:' + toBase64(gz)
}

export async function unpack(packed: string): Promise<string> {
  if (packed.startsWith('raw:')) return packed.slice(4)
  if (!packed.startsWith('gz:')) throw new Error('Copie illisible')
  const bytes = fromBase64(packed.slice(3))
  const out = await streamBytes(new Response(bytes as BodyInit).body!.pipeThrough(new DecompressionStream('gzip')))
  return new TextDecoder().decode(out)
}

// ---------- Trousseau iOS (app iPhone) ----------

export interface KeyValueNative {
  write(o: { key: string; value: string }): Promise<unknown>
  read(o: { key: string }): Promise<{ value: string | null }>
  remove(o: { key: string }): Promise<unknown>
}

/** Taille d'un morceau dans le trousseau. */
const CHUNK = 256 * 1024

interface SlotMeta {
  at: number
  learned: number
  chunks: number
}

/** Copies dans le trousseau : « jour » (la dernière) et « semaine » (renouvelée tous les 7 jours). */
export function keychainStore(kv: KeyValueNative): BackupStore {
  const metaKey = (slot: string) => `fala.${slot}.meta`
  const partKey = (slot: string, i: number) => `fala.${slot}.${i}`
  const readMeta = async (slot: string): Promise<SlotMeta | null> => {
    try {
      const { value } = await kv.read({ key: metaKey(slot) })
      return value ? (JSON.parse(value) as SlotMeta) : null
    } catch {
      return null
    }
  }
  const writeSlot = async (slot: string, packed: string, meta: Omit<SlotMeta, 'chunks'>) => {
    const old = await readMeta(slot)
    const chunks = Math.max(1, Math.ceil(packed.length / CHUNK))
    for (let i = 0; i < chunks; i++) await kv.write({ key: partKey(slot, i), value: packed.slice(i * CHUNK, (i + 1) * CHUNK) })
    // Les infos en dernier, puis on retire les morceaux en trop. Si l'écriture est coupée en route,
    // la copie « semaine » (écrite à un autre moment) reste bonne.
    await kv.write({ key: metaKey(slot), value: JSON.stringify({ ...meta, chunks }) })
    for (let i = chunks; i < (old?.chunks ?? 0); i++) await kv.remove({ key: partKey(slot, i) }).catch(() => undefined)
  }
  return {
    place: 'trousseau',
    survivesDelete: true,
    async list() {
      const out: BackupMeta[] = []
      for (const slot of ['jour', 'semaine']) {
        const m = await readMeta(slot)
        if (m) out.push({ id: slot, place: 'trousseau', at: m.at, learned: m.learned })
      }
      return out
    },
    async read(slot) {
      const m = await readMeta(slot)
      if (!m) return null
      let packed = ''
      for (let i = 0; i < m.chunks; i++) {
        const { value } = await kv.read({ key: partKey(slot, i) })
        if (value == null) return null
        packed += value
      }
      return unpack(packed)
    },
    async write(json, meta) {
      const packed = await pack(json)
      // « semaine » d'abord : si la copie du jour est encore récente on ne la touche pas,
      // sinon elle prend la place (une copie de 0 à 7 jours d'âge reste toujours là).
      const week = await readMeta('semaine')
      if (!week || meta.at - week.at >= WEEK) await writeSlot('semaine', packed, meta)
      await writeSlot('jour', packed, meta)
    },
  }
}

// ---------- Dossier Documents (app iPhone, visible dans Fichiers) ----------

const DIR = 'Sauvegardes'

export function documentsStore(): BackupStore {
  const fs = async () => import('@capacitor/filesystem')
  const indexPath = `${DIR}/index.json`
  const readIndex = async (): Promise<BackupMeta[]> => {
    const { Filesystem, Directory, Encoding } = await fs()
    try {
      const r = await Filesystem.readFile({ path: indexPath, directory: Directory.Documents, encoding: Encoding.UTF8 })
      return JSON.parse(String(r.data)) as BackupMeta[]
    } catch {
      return []
    }
  }
  return {
    place: 'fichiers',
    survivesDelete: false,
    async list() {
      const { Filesystem, Directory } = await fs()
      let names: string[] = []
      try {
        names = (await Filesystem.readdir({ path: DIR, directory: Directory.Documents })).files.map((f) => f.name)
      } catch {
        return []
      }
      const index = await readIndex()
      return names
        .filter((n) => /^fala-\d{4}-\d{2}-\d{2}\.json$/.test(n))
        .map((n) => index.find((m) => m.id === n) ?? { id: n, place: 'fichiers' as const, at: new Date(n.slice(5, 15) + 'T12:00').getTime(), learned: -1 })
    },
    async read(id) {
      const { Filesystem, Directory, Encoding } = await fs()
      try {
        return String((await Filesystem.readFile({ path: `${DIR}/${id}`, directory: Directory.Documents, encoding: Encoding.UTF8 })).data)
      } catch {
        return null
      }
    },
    async write(json, meta) {
      const { Filesystem, Directory, Encoding } = await fs()
      const name = `fala-${dayOf(meta.at)}.json`
      await Filesystem.writeFile({ path: `${DIR}/${name}`, data: json, directory: Directory.Documents, encoding: Encoding.UTF8, recursive: true })
      const all = await this.list()
      const keep = new Set(
        all
          .map((m) => m.id)
          .sort()
          .reverse()
          .slice(0, KEEP_DAYS),
      )
      for (const m of all) if (!keep.has(m.id)) await Filesystem.deleteFile({ path: `${DIR}/${m.id}`, directory: Directory.Documents }).catch(() => undefined)
      const index = [...(await readIndex()).filter((m) => keep.has(m.id) && m.id !== name), { id: name, place: 'fichiers' as const, ...meta }]
      await Filesystem.writeFile({ path: indexPath, data: JSON.stringify(index), directory: Directory.Documents, encoding: Encoding.UTF8, recursive: true })
    },
  }
}

// ---------- Base séparée du navigateur (site web) ----------

class SnapDB extends Dexie {
  snaps!: Table<{ day: string; at: number; learned: number; data: string }, string>
  constructor(name: string) {
    super(name)
    this.version(1).stores({ snaps: 'day' })
  }
}

export function browserStore(name = 'fala-sauvegardes'): BackupStore {
  const sdb = new SnapDB(name)
  return {
    place: 'navigateur',
    survivesDelete: false,
    async list() {
      return (await sdb.snaps.toArray()).map((s) => ({ id: s.day, place: 'navigateur' as const, at: s.at, learned: s.learned }))
    },
    async read(id) {
      return (await sdb.snaps.get(id))?.data ?? null
    },
    async write(json, meta) {
      await sdb.snaps.put({ day: dayOf(meta.at), ...meta, data: json })
      const days = (await sdb.snaps.toCollection().primaryKeys()).sort().reverse()
      await sdb.snaps.bulkDelete(days.slice(KEEP_DAYS))
    },
  }
}

// ---------- Choix des endroits ----------

let storesOverride: BackupStore[] | null = null

/** Pour les tests. */
export function setBackupStores(s: BackupStore[] | null) {
  storesOverride = s
}

let nativeStores: BackupStore[] | null = null

export async function backupStores(): Promise<BackupStore[]> {
  if (storesOverride) return storesOverride
  if (!isNativeApp()) return (nativeStores ??= [browserStore()])
  if (!nativeStores) {
    const { registerPlugin } = await import('@capacitor/core')
    nativeStores = [keychainStore(registerPlugin<KeyValueNative>('FalaBackup')), documentsStore()]
  }
  return nativeStores
}

// ---------- Copie ----------

export async function learnedCount(): Promise<number> {
  return db.cards.filter((c) => !!c.learnedAt).count()
}

/** Petite empreinte : si rien n'a bougé depuis la dernière copie, inutile d'en refaire une. */
async function signature(): Promise<string> {
  const [cards, logs, reviews, days, meta] = await Promise.all([db.cards.count(), db.logs.count(), db.reviews.count(), db.days.count(), db.meta.count()])
  const last = await db.logs.orderBy('id').last()
  return [cards, logs, reviews, days, meta, last?.id ?? 0].join(':')
}

export interface LastAuto {
  at: number
  learned: number
  /** Au moins une copie a été mise dans un endroit qui survit à la suppression de l'app. */
  safe: boolean
}

export function lastAutoBackup(): LastAuto | null {
  try {
    const v = JSON.parse(localStorage.getItem(LAST_KEY) ?? 'null') as LastAuto | null
    return v && v.at > 0 ? v : null
  } catch {
    return null
  }
}

let running: Promise<LastAuto | null> | null = null

/**
 * Fait une copie si besoin : jamais d'une app vide (elle écraserait une bonne copie après une réinstallation),
 * au plus une fois toutes les 20 minutes, et seulement si quelque chose a changé (ou pas de copie aujourd'hui).
 */
export function autoBackup(opts: { force?: boolean; now?: number } = {}): Promise<LastAuto | null> {
  if (running) return running
  running = (async () => {
    const now = opts.now ?? Date.now()
    const learned = await learnedCount()
    if (learned === 0) return null
    const last = lastAutoBackup()
    const sig = await signature()
    if (!opts.force && last) {
      const sameDay = dayOf(last.at) === dayOf(now)
      if (sameDay && now - last.at < MIN_GAP) return null
      if (sameDay && localStorage.getItem(SIG_KEY) === sig) return null
    }
    const json = await exportJSON()
    let safe = false
    let ok = false
    for (const s of await backupStores()) {
      try {
        await s.write(json, { at: now, learned })
        ok = true
        if (s.survivesDelete) safe = true
      } catch (e) {
        console.warn('Sauvegarde automatique impossible :', s.place, e)
      }
    }
    if (!ok) return null
    const info: LastAuto = { at: now, learned, safe }
    try {
      localStorage.setItem(LAST_KEY, JSON.stringify(info))
      localStorage.setItem(SIG_KEY, sig)
      // De nouveaux progrès sont protégés : une prochaine perte pourra de nouveau être réparée.
      localStorage.removeItem(DISMISS_KEY)
    } catch {
      /* rien */
    }
    return info
  })().finally(() => {
    running = null
  })
  return running
}

/** Toutes les copies, la plus récente d'abord. */
export async function listBackups(): Promise<BackupMeta[]> {
  const all: BackupMeta[] = []
  for (const s of await backupStores()) {
    try {
      all.push(...(await s.list()))
    } catch {
      /* endroit indisponible */
    }
  }
  return all.sort((a, b) => b.at - a.at)
}

export async function restoreBackup(m: Pick<BackupMeta, 'id' | 'place'>) {
  const store = (await backupStores()).find((s) => s.place === m.place)
  const json = await store?.read(m.id)
  if (!json) throw new Error('Cette copie est introuvable.')
  const res = await importJSON(json)
  try {
    localStorage.removeItem(SIG_KEY)
  } catch {
    /* rien */
  }
  return res
}

/**
 * Au démarrage : l'app est vide mais une copie avec des mots appris existe (réinstallation, données effacées).
 * Renvoie la meilleure copie à proposer, ou null.
 */
export async function restoreCandidate(): Promise<BackupMeta | null> {
  try {
    if (localStorage.getItem(DISMISS_KEY)) return null
  } catch {
    /* rien */
  }
  if ((await learnedCount()) > 0) return null
  const list = (await listBackups()).filter((m) => m.learned !== 0)
  return list[0] ?? null
}

/** « Repartir de zéro » ou « Tout effacer » : ne plus proposer de remettre les progrès. */
export function dismissRestore() {
  try {
    localStorage.setItem(DISMISS_KEY, '1')
  } catch {
    /* rien */
  }
}

/** Copie au démarrage puis chaque fois que l'app passe en arrière-plan. */
export function startAutoBackup() {
  const run = () => void autoBackup().catch(() => undefined)
  setTimeout(run, 4000)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') run()
  })
}
