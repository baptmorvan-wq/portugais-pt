// Conjugaisons : retrouve les verbes conjugués d'une phrase et leurs tables.
import { splitWords } from './gloss'

export interface VerbEntry {
  inf: string
  label: string
  fr: string
  kind: 'régulier' | 'irrégulier'
  group: string
  refl: boolean
  note: string | null
  tenses: Record<string, string[]>
}
export interface VerbData {
  tenses: string[]
  persons: string[]
  verbs: Record<string, VerbEntry>
}
export interface VerbHit {
  verb: VerbEntry
  form: string
  /** Cases utilisées dans la phrase : [temps, personne] ; vide = infinitif. */
  cells: [string, number][]
}

let data: VerbData = { tenses: [], persons: [], verbs: {} }
let index = new Map<string, { inf: string; tense: string | null; person: number }[]>()
// Mots trop ambigus (« como » = comment, bien plus que « je mange »).
const SKIP = new Set(['como'])

export function setVerbs(d: VerbData) {
  data = d
  index = new Map()
  const add = (f: string, v: { inf: string; tense: string | null; person: number }) => {
    const l = index.get(f) ?? []
    l.push(v)
    index.set(f, l)
  }
  for (const v of Object.values(d.verbs)) {
    add(v.inf, { inf: v.inf, tense: null, person: -1 })
    for (const [t, forms] of Object.entries(v.tenses)) forms.forEach((f, p) => add(f, { inf: v.inf, tense: t, person: p }))
  }
}

export function verbData(): VerbData {
  return data
}

/** Forme sans pronom collé : « levantei-me » → levantei, « divertimo-nos » → divertimos. */
function bare(word: string): string {
  const w = word.toLowerCase()
  if (!w.includes('-')) return w
  const [head, clitic] = w.split('-')
  if (clitic === 'nos' && head.endsWith('mo')) return head + 's'
  return head
}

export function findVerbs(text: string, prefer?: string): VerbHit[] {
  const hits = new Map<string, VerbHit>()
  for (const p of splitWords(text)) {
    if (!p.word) continue
    const w = bare(p.t)
    if (SKIP.has(w)) continue
    let found = index.get(w)
    if (!found) continue
    if (prefer && found.some((f) => f.inf === prefer)) found = found.filter((f) => f.inf === prefer)
    for (const f of found) {
      const verb = data.verbs[f.inf]
      const h = hits.get(f.inf) ?? { verb, form: p.t, cells: [] }
      if (f.tense) h.cells.push([f.tense, f.person])
      hits.set(f.inf, h)
    }
  }
  return [...hits.values()]
}
