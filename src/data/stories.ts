// Histoires du jour : chargement (public/data/histoires.json) et histoires lues (table meta).
import { db } from './db'
import { dayKey } from './repo'
import type { Catalog } from './catalog'
import type { CardRecord } from '../core/srs'
import { storyOfDay, type Story } from '../core/stories'

const READ = 'story:read:'
const TODAY = 'story:today'

let loaded: Promise<Story[]> | null = null

export function loadStories(): Promise<Story[]> {
  if (!loaded) {
    loaded = fetch(import.meta.env.BASE_URL + 'data/histoires.json', { cache: 'no-cache' })
      .then((r) => {
        if (!r.ok && r.status !== 0) throw new Error(String(r.status))
        return r.json() as Promise<{ stories: Story[] }>
      })
      .then((d) => d.stories)
    loaded.catch(() => (loaded = null))
  }
  return loaded
}

/** Un mot compte comme connu dès qu'il est appris (ou marqué « trop facile »). */
export function knownFn(cards: Map<string, CardRecord>, catalog: Catalog): (id: string) => boolean {
  return (id) => {
    const c = cards.get(id)
    return !!c && catalog.byId.has(id) && (!!c.learnedAt || !!c.easy)
  }
}

export async function readStories(): Promise<Map<string, Date>> {
  const rows = await db.meta.where('key').startsWith(READ).toArray()
  return new Map(rows.map((r) => [r.key.slice(READ.length), new Date(r.value as string)]))
}

export async function markStoryRead(id: string, now = new Date()): Promise<void> {
  await db.meta.put({ key: READ + id, value: now.toISOString() })
}

/** Histoire du jour (gardée pour la journée), ou rien si aucune n'est encore assez facile. */
export async function todayStory(stories: Story[], known: (id: string) => boolean, now = new Date()): Promise<Story | null> {
  const day = dayKey(now)
  const saved = ((await db.meta.get(TODAY))?.value as { day: string; id: string } | undefined) ?? null
  const read = await readStories()
  // L'histoire lue aujourd'hui reste celle du jour (pour la relire) ; sinon on n'en propose pas une déjà lue.
  const s = storyOfDay(stories, known, read, day, saved)
  if (s && (!saved || saved.day !== day || saved.id !== s.id)) await db.meta.put({ key: TODAY, value: { day, id: s.id } })
  return s
}
