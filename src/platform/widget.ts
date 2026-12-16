// Widget iPhone « Mots difficiles » (app native seulement, voir ios/App/FalaWidget).
// Fala lui donne la liste des mots à afficher ; le widget montre 2 mots en français, cache le portugais
// (on le cherche, puis on touche « Voir ») et change de mots toutes les 2 heures, de 7 h à 23 h.
// Un 2e widget, « Quiz », montre un de ces mots avec des traductions à toucher.
// Les widgets ne notent rien : ils ne changent ni le planning ni les mots difficiles.
import { registerPlugin } from '@capacitor/core'
import type { Catalog } from '../data/catalog'
import type { Item } from '../core/types'
import type { CardRecord } from '../core/srs'
import { getCards, getMnemo } from '../data/repo'
import { isNativeApp } from './native'

export interface WidgetWord {
  id: string
  fr: string
  pt: string
  /** Astuce mnémotechnique de Sardi, si elle existe déjà. */
  tip?: string
  /** Mauvaises réponses du widget Quiz. */
  wrong?: string[]
}

interface FalaWidgetPlugin {
  setWords(o: { words: WidgetWord[] }): Promise<{ ok: boolean; changed: boolean }>
  takePending(): Promise<{ id: string | null }>
  addListener(event: 'open', f: () => void): Promise<{ remove: () => Promise<void> }>
}

const FalaWidget = registerPlugin<FalaWidgetPlugin>('FalaWidget')

/** 2 mots par créneau de 2 h, de 7 h à 23 h : chacun des 8 mots revient 2 fois par jour. */
export const WIDGET_MAX = 8
/** Toucher le widget sans mot précis (aucun mot dans la liste). */
const ALL = '__all__'

/**
 * Mots du widget : les mots difficiles d'abord (les moins réussis en tête). S'il en manque,
 * les derniers mots appris, encore fragiles, complètent la liste pour qu'elle ne soit jamais vide.
 */
export function widgetWordIds(hard: string[], cards: Map<string, CardRecord>, catalog: Catalog, max = WIDGET_MAX): string[] {
  const out = hard.filter((id) => catalog.byId.has(id)).slice(0, max)
  if (out.length < max) {
    const recent = [...cards.values()]
      .filter((c) => c.learnedAt && !c.easy && !c.known && catalog.byId.has(c.id) && !out.includes(c.id))
      .sort((a, b) => new Date(b.learnedAt!).getTime() - new Date(a.learnedAt!).getTime())
    out.push(...recent.slice(0, max - out.length).map((c) => c.id))
  }
  return out
}

/**
 * Mauvaises réponses du widget Quiz : d'autres mots portugais du même genre (nom, verbe…),
 * jamais un synonyme accepté ni un mot proche du sens, pour qu'il n'y ait qu'une bonne réponse.
 */
export function quizDistractors(item: Item, catalog: Catalog, n = 2, rng: () => number = Math.random): string[] {
  const no = new Set([item.pt, ...(item.alt ?? []), ...(item.near ?? [])].map((x) => x.toLowerCase()))
  const pool = catalog.items.filter((i) => i.kind === item.kind && !i.verb && !i.custom && i.id !== item.id && !no.has(i.pt.toLowerCase()))
  const out: string[] = []
  for (let guard = 0; out.length < n && guard < 200 && pool.length; guard++) {
    const pt = pool[Math.floor(rng() * pool.length)].pt
    if (!out.includes(pt)) out.push(pt)
  }
  return out
}

/** Donne au widget la liste à jour (à chaque affichage de l'accueil, donc après chaque leçon). */
export async function syncWidget(catalog: Catalog, hard: string[]): Promise<void> {
  if (!isNativeApp()) return
  try {
    const ids = widgetWordIds(hard, await getCards(), catalog)
    const words = await Promise.all(
      ids.map(async (id): Promise<WidgetWord> => {
        const it = catalog.byId.get(id)!
        const tip = (await getMnemo(id))?.text
        const w: WidgetWord = { id, fr: it.fr, pt: it.pt, wrong: quizDistractors(it, catalog) }
        return tip ? { ...w, tip } : w
      }),
    )
    await FalaWidget.setWords({ words })
  } catch {
    // App installée sans le widget (ancienne version) : rien à faire.
  }
}

/**
 * Appelle `open` quand on touche le widget : avec l'identifiant du mot affiché, ou null s'il n'y
 * en avait pas. Couvre l'ouverture de Fala par le widget et le retour dans Fala déjà ouverte.
 */
export function onWidgetOpen(open: (id: string | null) => void): () => void {
  if (!isNativeApp()) return () => {}
  let stopped = false
  const take = () =>
    FalaWidget.takePending()
      .then(({ id }) => {
        if (!stopped && id) open(id === ALL ? null : id)
      })
      .catch(() => {})
  void take()
  const handle = FalaWidget.addListener('open', () => void take()).catch(() => null)
  return () => {
    stopped = true
    void handle.then((h) => h?.remove())
  }
}
