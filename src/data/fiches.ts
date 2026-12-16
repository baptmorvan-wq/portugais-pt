// « Mes fiches » : les fiches de révision gardées sur l'appareil (db.meta, clé fiche:<id>),
// incluses dans la sauvegarde complète.
import { db } from './db'
import type { Fiche } from '../core/fiche'

const PREFIX = 'fiche:'
const subs = new Set<() => void>()
let version = 0
const changed = () => {
  version++
  subs.forEach((f) => f())
}
export function subscribeFiches(f: () => void) {
  subs.add(f)
  return () => {
    subs.delete(f)
  }
}
export const fichesVersion = () => version

export async function saveFiche(f: Fiche): Promise<void> {
  await db.meta.put({ key: PREFIX + f.id, value: f })
  changed()
}

export async function deleteFiche(id: string): Promise<void> {
  await db.meta.delete(PREFIX + id)
  changed()
}

/** Les plus récentes d'abord. */
export async function listFiches(): Promise<Fiche[]> {
  const rows = await db.meta.where('key').startsWith(PREFIX).toArray()
  return rows
    .map((r) => r.value as Fiche)
    .filter((f) => f && typeof f.title === 'string' && Array.isArray(f.blocks))
    .sort((a, b) => b.createdAt - a.createdAt)
}
