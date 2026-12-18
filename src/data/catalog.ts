// Chargement du catalogue : fichiers JSON dans /data, listés par packs.json.
// Ajouter un fichier et l'inscrire dans packs.json suffit : pas de recompilation.
import type { Dialogue, Item } from '../core/types'
import { setGlossary } from '../core/gloss'
import { setVerbs, type VerbData } from '../core/verbs'
import { registerTransparent } from '../core/transparent'

export interface Catalog {
  items: Item[]
  byId: Map<string, Item>
  dialogues: Dialogue[]
  /** Formes de chaque verbe (pour les choix de conjugaison). */
  paradigms: Record<string, string[]>
  /** Noms des fichiers audio disponibles (hash). */
  audio: Set<string>
  /** Phrases qui ont une vraie voix lente (mots séparés) : fichier `<hash>-lent2.mp3` (refait le 18/12 : coupes recalées). */
  slow?: Set<string>
  /** Fichiers encore en voix Piper (moins nette). */
  piper?: Set<string>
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
  registerTransparent(sorted)
  return { items: sorted, byId, dialogues: [...dialogues].sort((a, b) => a.order - b.order), paradigms, audio: new Set(audio) }
}

export async function loadCatalog(customItems: Item[] | Promise<Item[]> = []): Promise<Catalog> {
  const idx = await getJSON<PacksIndex>(base() + 'packs.json')
  // Tous les fichiers en même temps (et non l'un après l'autre) : l'ouverture ne paie qu'un aller-retour.
  const [custom, packs, dlg, paradigms, glossary, verbs, audio, slow, piper] = await Promise.all([
    customItems,
    Promise.all(idx.packs.map((p) => getJSON<{ items: Item[] }>(base() + p))),
    Promise.all(idx.dialogues.map((p) => getJSON<{ dialogues: Dialogue[] }>(base() + p))),
    getJSON<Record<string, string[]>>(base() + idx.paradigms, {}),
    idx.glossary ? getJSON<Record<string, string>>(base() + idx.glossary, {}) : null,
    idx.verbs ? getJSON<VerbData>(base() + idx.verbs, { tenses: [], persons: [], verbs: {} }) : null,
    getJSON<string[]>(import.meta.env.BASE_URL + 'audio/index.json', []),
    getJSON<string[]>(import.meta.env.BASE_URL + 'audio/slow.json', []).catch(() => [] as string[]),
    getJSON<string[]>(import.meta.env.BASE_URL + 'audio/piper.json', []).catch(() => [] as string[]),
  ])
  if (glossary) setGlossary(glossary)
  if (verbs) setVerbs(verbs)
  const c = buildCatalog(
    [...packs.flatMap((p) => p.items), ...custom],
    dlg.flatMap((d) => d.dialogues),
    paradigms,
    audio,
  )
  return { ...c, slow: new Set(slow), piper: new Set(piper) }
}
