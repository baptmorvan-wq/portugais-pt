// Chargement du catalogue : fichiers JSON dans /data, listés par packs.json.
// Ajouter un fichier et l'inscrire dans packs.json suffit : pas de recompilation.
import type { Dialogue, Item } from '../core/types'
import { setGlossary } from '../core/gloss'
import { setVerbs, type VerbData } from '../core/verbs'

export interface Catalog {
  items: Item[]
  byId: Map<string, Item>
  dialogues: Dialogue[]
  /** Formes de chaque verbe (pour les choix de conjugaison). */
  paradigms: Record<string, string[]>
  /** Noms des fichiers audio disponibles (hash). */
  audio: Set<string>
}

interface PacksIndex {
  packs: string[]
  dialogues: string[]
  paradigms: string
  glossary?: string
  verbs?: string
}

const base = () => import.meta.env.BASE_URL + 'data/'

async function getJSON<T>(url: string, fallback?: T): Promise<T> {
  const res = await fetch(url, { cache: 'no-cache' })
  if (!res.ok) {
    if (fallback !== undefined) return fallback
    throw new Error(`Impossible de charger ${url} (${res.status})`)
  }
  return res.json() as Promise<T>
}

export function buildCatalog(items: Item[], dialogues: Dialogue[], paradigms: Record<string, string[]>, audio: string[] = []): Catalog {
  const byId = new Map<string, Item>()
  for (const it of items) {
    if (byId.has(it.id)) console.warn('Identifiant en double :', it.id)
    byId.set(it.id, it)
  }
  const sorted = [...byId.values()].sort((a, b) => a.rank - b.rank)
  return { items: sorted, byId, dialogues: [...dialogues].sort((a, b) => a.order - b.order), paradigms, audio: new Set(audio) }
}

export async function loadCatalog(custom: Item[] = []): Promise<Catalog> {
  const idx = await getJSON<PacksIndex>(base() + 'packs.json')
  const packs = await Promise.all(idx.packs.map((p) => getJSON<{ items: Item[] }>(base() + p)))
  const dlg = await Promise.all(idx.dialogues.map((p) => getJSON<{ dialogues: Dialogue[] }>(base() + p)))
  const paradigms = await getJSON<Record<string, string[]>>(base() + idx.paradigms, {})
  if (idx.glossary) setGlossary(await getJSON<Record<string, string>>(base() + idx.glossary, {}))
  if (idx.verbs) setVerbs(await getJSON<VerbData>(base() + idx.verbs, { tenses: [], persons: [], verbs: {} }))
  const audio = await getJSON<string[]>(import.meta.env.BASE_URL + 'audio/index.json', [])
  return buildCatalog(
    [...packs.flatMap((p) => p.items), ...custom],
    dlg.flatMap((d) => d.dialogues),
    paradigms,
    audio,
  )
}
