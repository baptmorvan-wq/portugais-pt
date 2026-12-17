// Relier les mots d'un texte quelconque au catalogue, avec les mêmes règles que les histoires
// (content/histoires_build.py, fonction annotate) : formes fléchies et conjuguées → mot du
// catalogue, petits mots de grammaire et mots transparents → toujours compris, le reste → nouveau.
// Sert à mesurer la couverture d'une histoire générée par Sardi ou d'un extrait collé, en lemmes
// (étape 2 du plan « Élargir Fala à toute la langue »).

import type { Story, StoryRef, StorySentence } from './stories'

export interface LemmaIndex {
  single: Record<string, string[]>
  multi: Record<string, string>
  free: string[]
  transparent: string[]
  alias: Record<string, string>
}

const WORD = /[\p{L}\d]+(?:-[\p{L}\d]+)*/gu
const norm = (s: string) => s.normalize('NFC').toLowerCase()

export interface Annotator {
  annotate(sentence: string): [string, StoryRef][]
}

export function makeAnnotator(ix: LemmaIndex, ids?: { has(id: string): boolean }): Annotator {
  const free = new Set(ix.free)
  const transparent = new Set(ix.transparent)
  const multi = Object.entries(ix.multi)
    .map(([expr, id]) => ({ words: expr.split(' '), id }))
    .sort((a, b) => b.words.length - a.words.length)
  return {
    annotate(sentence: string) {
      const toks = [...sentence.matchAll(WORD)].map((m) => m[0])
      const low = toks.map(norm)
      const refs: (StoryRef | null)[] = toks.map(() => null)
      for (const { words, id } of multi) {
        if (words.length > low.length) continue
        for (let i = 0; i + words.length <= low.length; i++) {
          if (words.every((w, j) => low[i + j] === w) && refs.slice(i, i + words.length).every((r) => r === null)) for (let j = i; j < i + words.length; j++) refs[j] = [id]
        }
      }
      low.forEach((w, i) => {
        if (refs[i] !== null) return
        if (free.has(w) || /^\d+$/.test(w)) return void (refs[i] = 0)
        if (ix.single[w]) return void (refs[i] = ix.single[w])
        if (ix.alias[w] && (!ids || ids.has(ix.alias[w]))) return void (refs[i] = [ix.alias[w]])
        if (transparent.has(w)) return void (refs[i] = 0)
        if (w.includes('-')) {
          const [head, ...rest] = w.split('-')
          if (ix.single[head] && rest.every((p) => free.has(p))) return void (refs[i] = ix.single[head])
          if (free.has(head) && rest.every((p) => ix.single[p] || free.has(p))) {
            const hit = rest.find((p) => ix.single[p])
            return void (refs[i] = hit ? ix.single[hit] : 0)
          }
        }
        // Nom propre (majuscule hors début de phrase) : compris.
        if (i > 0 && /^\p{Lu}/u.test(toks[i])) return void (refs[i] = 0)
        refs[i] = 1
      })
      return toks.map((t, i) => [t, refs[i] as StoryRef])
    },
  }
}

/** Coupe un texte en phrases (., !, ? suivis d'un espace ou de la fin). */
export function splitSentences(text: string): string[] {
  return text
    .replace(/\s+/g, ' ')
    .split(/(?<=[.!?…»])\s+(?=[«"“\p{Lu}\d—-])/u)
    .map((s) => s.trim())
    .filter((s) => /\p{L}/u.test(s))
}

/** Une histoire faite d'un texte libre (traductions vides si absentes). */
export function storyFromText(an: Annotator, id: string, title: string, titleFr: string, sentences: { pt: string; fr?: string }[]): Story {
  const out: StorySentence[] = sentences.map((s) => ({ pt: s.pt, fr: s.fr ?? '', w: an.annotate(s.pt) }))
  return { id, order: 1000, title, titleFr, sentences: out }
}

let loaded: Promise<LemmaIndex> | null = null
export function loadLemmas(base = ''): Promise<LemmaIndex> {
  if (!loaded) {
    loaded = fetch(base + 'data/lemmes.json').then((r) => {
      if (!r.ok) throw new Error(String(r.status))
      return r.json() as Promise<LemmaIndex>
    })
    loaded.catch(() => (loaded = null))
  }
  return loaded
}
