// Mots « jumeaux » : presque la même forme (pão / pau, avó / avô, mãe / mão, bom / bem).
// Appris en même temps, tant qu'ils sont fragiles, ils se mélangent : la ressemblance de forme
// gêne plus que celle du sens (Nakata 2020, rapport « Comment le cerveau apprend les mots »).
// On les présente donc à quelques jours d'écart.
import type { Item } from './types'
import { stripAccents } from './text'

function bare(pt: string): string {
  return stripAccents(pt.toLowerCase())
    .replace(/[^a-z\s-]/g, '')
    .replace(/^(o|a|os|as|um|uma)\s+/, '')
    .trim()
}

/** Distance d'édition bornée : vrai si a et b diffèrent d'au plus une lettre. */
function oneEditApart(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false
  let i = 0
  let j = 0
  let edits = 0
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++
      j++
      continue
    }
    if (++edits > 1) return false
    if (a.length > b.length) i++
    else if (b.length > a.length) j++
    else {
      i++
      j++
    }
  }
  return edits + (a.length - i) + (b.length - j) <= 1
}

/** Deux mots portugais assez proches pour se confondre quand on les apprend ensemble. */
export function areTwins(a: string, b: string): boolean {
  const x = bare(a)
  const y = bare(b)
  if (x.length < 3 || y.length < 3) return false
  return oneEditApart(x, y)
}

const sense = (fr: string) => stripAccents(fr.toLowerCase().replace(/\([^)]*\)/g, '')).replace(/[^a-z]/g, '')

/**
 * Jumeaux à séparer dans le temps. Deux formes du même mot (zangado / zangada, desculpa / desculpe :
 * même sens en français) s'apprennent au contraire ensemble.
 */
export function twinItems(a: Item, b: Item): boolean {
  return areTwins(a.pt, b.pt) && sense(a.fr) !== sense(b.fr)
}
