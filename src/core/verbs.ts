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
  /** Participe passé (forme courte pt-PT quand elle existe : pago, ganho, aceite). */
  participle?: string
  /** Famille d'irréguliers (« prétérit fort », « e → i (sinto) »…). */
  family?: string
  /** Cases qui s'écartent du modèle régulier ou de leur pont : [temps, personne]. */
  irr?: [string, number][]
  /** Phrases d'entraînement par temps, une par personne : le temps se déduit du repère (ontem…). */
  phrases?: Record<string, (VerbPhrase | null)[]>
  /** Autres situations pour les verbes courants (même temps, même personne) : la question change d'une fois à l'autre. */
  more?: Record<string, (VerbPhrase | null)[][]>
  /** Traduction française de chaque forme, par temps et personne (« j'ai emporté / j'ai emmené »). */
  frForms?: Record<string, (string | null)[]>
}
export interface VerbPhrase {
  /** Phrase pt-PT complète (« Ontem fizemos o jantar. »). */
  pt: string
  /** Partie à produire : la forme, avec le pronom en enclise si besoin (levantámo-nos). */
  ans: string
  /** Indice en français, sans nom de temps (« Hier, nous… »). */
  cue: string
  /** Sens de l'action en français (« faire le dîner »). */
  gloss: string
  /** « Réponds » (eu, nós) : question posée à « tu » / « vocês », et la réponse attendue. */
  q?: string
  a?: string
  /** La question et la réponse balisées ([[repère]], **verbe**), en portugais puis en français. */
  qc?: string
  ac?: string
  qf?: string
  af?: string
  /** Écoute éclair : la même phrase sans repère de temps (« Ele fez o jantar. »). */
  bare?: string
}
export interface Bridge {
  /** Case d'où se déduit le temps : [temps ou « infinitif », personne]. */
  from: [string, number]
  rule: string
}
export interface VerbData {
  tenses: string[]
  persons: string[]
  verbs: Record<string, VerbEntry>
  bridges?: Record<string, Bridge>
  families?: Record<string, string>
  /** Temps travaillés dans l'exercice oral. */
  practice?: string[]
  /** Pronoms dits avec la forme (eu, tu, ele, nós, eles). */
  sayPronouns?: string[]
  /** Paliers de la section Verbes, dans l'ordre : des phrases utiles plutôt que des tableaux. */
  levels?: VerbLevel[]
  /** Structures de l'oral (vou fazer, estou a fazer) : auxiliaire au présent + infinitif. */
  structures?: Record<string, { key: string; aux: string; link: string }>
}
export interface VerbLevel {
  name: string
  tenses: string[]
  /** Exemples de formes (« vou fazer, estou a fazer »). */
  ex: string
}

/** Temps de l'indicatif : ceux qu'on repère dans les phrases avant les temps dérivés. */
export const INDICATIVE = ['Présent', 'Passé (pretérito perfeito)', 'Imparfait', 'Futur', 'Conditionnel']

/** Libellé court d'un temps (« Passé (pretérito perfeito) » → « passé »). */
export function shortTense(t: string): string {
  return t.split(' (')[0].toLowerCase()
}

/**
 * Marque de personne en fin de forme, identique dans presque tous les temps :
 * tu → -s (-ste au passé), nós → -mos, eles → -m / -ão. Renvoie [début, marque].
 */
export function personMarker(form: string, person: number): [string, string] {
  const cut = (n: number): [string, string] => [form.slice(0, form.length - n), form.slice(form.length - n)]
  if (!form) return ['', '']
  if (person === 1) {
    if (/ste$/.test(form)) return cut(3)
    if (/s$/.test(form)) return cut(1)
  }
  if (person === 3 && /mos$/.test(form)) return cut(3)
  if (person === 4) {
    if (/ão$/.test(form)) return cut(2)
    if (/m$/.test(form)) return cut(1)
  }
  return [form, '']
}

export function isIrregularCell(v: VerbEntry, tense: string, person: number): boolean {
  return !!v.irr?.some(([t, p]) => t === tense && p === person)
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
    // L'impératif est repéré à part (verbe en tête de phrase), il partage ses formes avec d'autres temps.
    for (const [t, forms] of Object.entries(v.tenses)) if (t !== 'Impératif') forms.forEach((f, p) => f && add(f, { inf: v.inf, tense: t, person: p }))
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
  // « vai » est d'abord un présent : on ne garde les subjonctifs que s'il n'y a pas d'indicatif.
  for (const h of hits.values()) {
    const ind = h.cells.filter(([t]) => INDICATIVE.includes(t))
    if (ind.length) h.cells = ind
  }
  return [...hits.values()]
}

/** Toutes les phrases d'une case (temps × personne) : la situation de base puis les autres. */
export function phrasesFor(v: VerbEntry, tense: string, person: number): VerbPhrase[] {
  const out: VerbPhrase[] = []
  const base = v.phrases?.[tense]?.[person]
  if (base) out.push(base)
  for (const row of v.more?.[tense] ?? []) if (row[person]) out.push(row[person]!)
  return out
}

/** Pronoms qu'on accroche au verbe par un tiret, et leur sens. */
const CLITIC: Record<string, string> = {
  me: 'me', te: 'te', se: 'se', nos: 'nous', vos: 'vous',
  o: 'le', a: 'la', os: 'les', as: 'les', lo: 'le', la: 'la', los: 'les', las: 'les', no: 'le', na: 'la',
  lhe: 'lui', lhes: 'leur',
}

/** « vemo-nos » : explique le tiret (pronom accroché au verbe), en une ligne. */
export function cliticHint(word: string): string | null {
  const m = /^(.+)-(\p{L}+)$/u.exec(word.toLowerCase().replace(/[.,!?;:…»«"]/g, ''))
  if (!m || !CLITIC[m[2]]) return null
  const [, head, pro] = m
  const full = pro === 'nos' && head.endsWith('mo') ? `${head}s` : head
  const dropped = full !== head ? ` (le -s de ${full} tombe devant nos)` : ''
  return `Le tiret accroche le pronom « ${pro} » (${CLITIC[pro]}) au verbe ${full}${dropped}.`
}

/** La forme touchée s'écrit comme l'infinitif (« nadar ») : on la lit comme l'infinitif. */
export function isInfinitive(h: VerbHit): boolean {
  return !h.cells.length || bare(h.form) === h.verb.inf
}

/** Traduction française d'une forme touchée : la case conjuguée, sinon le sens de l'infinitif. */
export function verbGloss(h: VerbHit): string | null {
  // « nadar » après « estou a » : l'infinitif, pas le subjonctif futur qui s'écrit pareil.
  if (!isInfinitive(h)) for (const [t, p] of h.cells) {
    const f = h.verb.frForms?.[t]?.[p]
    if (f) return f
  }
  return h.verb.fr ? h.verb.fr.charAt(0).toLowerCase() + h.verb.fr.slice(1) : null
}

/**
 * Écoute éclair avant la réponse : un mot qui porte le temps (forme conjuguée du verbe de la phrase,
 * ou de ir / estar, les auxiliaires de « vai falar » et « está a falar ») ne donne que le sens du verbe
 * (« fez » → fazer, faire), jamais sa traduction conjuguée ni son temps : on comprend la phrase sans
 * qu'on nous souffle la réponse. null : mot ordinaire, traduit normalement.
 */
export function tenseFreeGloss(word: string, inf: string): { inf: string; fr: string } | null {
  const w = bare(word.replace(/[.,!?;:…»«"]/g, ''))
  // Directement dans l'index : « como » (mis de côté ailleurs, « comment ») est bien « je mange » ici.
  const found = (index.get(w) ?? []).filter((f) => f.tense)
  const hit = found.find((f) => f.inf === inf) ?? found.find((f) => f.inf === 'ir' || f.inf === 'estar')
  if (!hit || w === hit.inf) return null
  const v = data.verbs[hit.inf]
  const fr = v?.fr ? v.fr.charAt(0).toLowerCase() + v.fr.slice(1) : '—'
  return { inf: hit.inf, fr }
}
