// Mots transparents : le mot portugais ressemble à sa traduction française (difícil / difficile,
// importante / important, porta / porte). Ils sont faciles à retenir, mais ce n'est pas parce qu'on
// les comprend en les lisant qu'on y pense tout seul pour parler : il faut quand même créer le lien
// en mémoire. Ils ne sont donc pas proposés au tri « Je connais déjà » ; ils sont appris comme les
// autres et passeront vite au long terme puisqu'ils seront presque toujours réussis
// (remarque de Baptiste, 10/12).

import type { Item } from './types'
import { levenshtein, normalize, stripAccents } from './text'

/** Ressemblance (0 à 1) au-dessus de laquelle deux mots se devinent l'un l'autre. */
export const TRANSPARENT_SIMILARITY = 0.7
/** En dessous de cette longueur, la ressemblance ne veut rien dire (ou / où, a / à). */
const MIN_LENGTH = 4

const PT_ARTICLES = /^(o|a|os|as|um|uma|uns|umas)\s+/
const FR_ARTICLES = /^(le|la|les|un|une|des|du|de la|l'|se |s')\s*/

function forms(s: string, articles: RegExp): string[] {
  return normalize(s)
    .split(/[/,;]| ou /)
    .map((m) => stripAccents(m.trim()).replace(articles, '').replace(/[-' ]/g, ''))
    .filter((m) => m.length >= MIN_LENGTH)
}

/** Ressemblance entre deux mots déjà simplifiés : 1 = identiques. */
export function similarity(a: string, b: string): number {
  return 1 - levenshtein(a, b) / Math.max(a.length, b.length)
}

/**
 * Le mot portugais se devine depuis le français (et inversement). Seul le mot appris compte, pas
 * ses variantes (perceber reste opaque même si compreender est accepté). Les expressions ne le sont jamais.
 */
export function isTransparent(item: Pick<Item, 'pt' | 'fr' | 'kind'>): boolean {
  if (item.kind === 'expression') return false
  const pt = forms(item.pt, PT_ARTICLES)
  const fr = forms(item.fr, FR_ARTICLES)
  return pt.some((p) => fr.some((f) => similarity(p, f) >= TRANSPARENT_SIMILARITY))
}

/** Mots transparents du catalogue chargé (rempli par buildCatalog). */
const transparentIds = new Set<string>()

export function registerTransparent(items: Iterable<Item>): void {
  transparentIds.clear()
  for (const it of items) if (it.kind !== 'forme' && isTransparent(it)) transparentIds.add(it.id)
}

export function isTransparentId(id: string): boolean {
  return transparentIds.has(id)
}
