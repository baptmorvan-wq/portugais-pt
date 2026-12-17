// Histoires du jour : chargement (public/data/histoires.json) et histoires lues (table meta).
import { db } from './db'
import { dayKey } from './repo'
import type { Catalog } from './catalog'
import type { CardRecord } from '../core/srs'
import { storyOfDay, type Story } from '../core/stories'

const READ = 'story:read:'
/** Histoires écrites par Sardi (core/storyGen.ts), gardées pour être relues. */
const GEN = 'story:gen:'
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
  // Les histoires écrites par Sardi s'ajoutent à celles du livre.
  const all = [...stories, ...(await genStories())]
  // L'histoire lue aujourd'hui reste celle du jour (pour la relire) ; sinon on n'en propose pas une déjà lue.
  const s = storyOfDay(all, known, read, day, saved)
  if (s && (!saved || saved.day !== day || saved.id !== s.id)) await db.meta.put({ key: TODAY, value: { day, id: s.id } })
  return s
}

export async function genStories(): Promise<Story[]> {
  const rows = await db.meta.where('key').startsWith(GEN).toArray()
  return rows.map((r) => r.value as Story).sort((a, b) => a.id.localeCompare(b.id))
}

/** Nombre de propositions demandées à Sardi avant d'abandonner. */
const GEN_TRIES = 3
/** Mots connus envoyés à Sardi (les plus utiles d'abord) et mots cibles à placer. */
const GEN_WORDS = 150
const GEN_TARGETS = 4

/**
 * Sardi écrit une histoire avec les mots appris : jusqu'à 3 propositions, chacune vérifiée
 * (couverture ≥ 95 % en lemmes, pas de tournure brésilienne) ; la première qui passe devient
 * l'histoire du jour. Lève une erreur sans clé, sans réseau, ou si aucune ne passe.
 */
export async function writeStory(catalog: Catalog, now = new Date()): Promise<Story> {
  const { askStoryDraft } = await import('../platform/ai')
  const { loadLemmas, makeAnnotator } = await import('../core/lemmas')
  const { storyGenRequest, parseStoryDraft, checkDraft, bestDraft } = await import('../core/storyGen')
  const [ix, cards, stories, gen] = await Promise.all([loadLemmas(import.meta.env.BASE_URL), getCardsLazy(), loadStories(), genStories()])
  const known = knownFn(cards, catalog)
  const an = makeAnnotator(ix, catalog.byId)
  const learned = catalog.items.filter((it) => it.kind !== 'forme' && known(it.id))
  const solid = learned.filter((it) => (cards.get(it.id)?.fsrs.stability ?? 0) >= 10)
  const fragile = learned.filter((it) => (cards.get(it.id)?.fsrs.stability ?? 0) < 10)
  const pick = <T,>(a: T[], n: number) => [...a].sort(() => Math.random() - 0.5).slice(0, n)
  const words = pick(solid.length >= 60 ? solid : learned, GEN_WORDS).map((it) => it.pt)
  const targets = pick(fragile, GEN_TARGETS).map((it) => it.pt)
  const avoid = [...stories, ...gen].map((s) => s.titleFr).slice(-40)
  const id = `g${now.getTime()}`
  const checks = []
  for (let k = 0; k < GEN_TRIES; k++) {
    const d = parseStoryDraft(await askStoryDraft(storyGenRequest(words, targets, avoid)))
    if (!d) continue
    const c = checkDraft(d, an, known, id)
    checks.push(c)
    if (c.ok) break
  }
  const best = bestDraft(checks)
  if (!best) throw new Error('Sardi n’a pas réussi à écrire une histoire assez facile. Réessaie plus tard.')
  await db.meta.put({ key: GEN + id, value: best.story })
  await db.meta.put({ key: TODAY, value: { day: dayKey(now), id } })
  return best.story
}

async function getCardsLazy() {
  const { getCards } = await import('./repo')
  return getCards()
}
