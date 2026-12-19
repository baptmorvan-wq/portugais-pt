// Les verbes dans la leçon du jour (rapport « Verbes - meilleure méthode », 07/12) :
// - au plus 2 questions entendues par leçon (« O que fizeste ontem? » → on répond à voix haute) ;
// - les formes clés d'un verbe appris arrivent une à une, tous temps mélangés (pas de palier à attendre) ;
// - de temps en temps, une écoute éclair : « avant, maintenant ou bientôt ? ».
import { cardIdFor, type DrillItem } from './verbDrill'
import { phrasesFor, type VerbData, type VerbEntry } from './verbs'
import { isDue, type CardRecord } from './srs'
import { shuffle, type Rng } from './rng'
import { normalize, stripAccents } from './text'
import type { Item } from './types'

export const P = 'Présent'
export const PS = 'Passé (pretérito perfeito)'
export const I = 'Imparfait'
export const FP = 'Futur proche (ir + infinitif)'
export const EC = 'En cours (estar a + infinitif)'

/** Questions de verbes par leçon (au plus). 2 → 1 le 16/12 pour raccourcir les leçons. */
export const LESSON_VERBS = 1
/** Formes nouvelles par leçon (au plus) : une forme jamais vue est d'abord montrée. */
export const LESSON_NEW_VERBS = 1

/**
 * Formes clés d'un verbe, dans l'ordre où elles arrivent : ce qu'on dit de soi (eu), puis de « nous ».
 * Présent, passé, futur proche et imparfait se mélangent d'un verbe à l'autre.
 */
export const KEY_CELLS: [string, number][] = [
  [P, 0],
  [PS, 0],
  [FP, 0],
  [PS, 3],
  [I, 0],
  [P, 3],
]

/** Verbes déjà appris comme mots (la section Verbes ne travaille que ce qu'on connaît). */
export function knownVerbs(items: Item[], cards: Map<string, CardRecord>, data: VerbData, verbOf: (it: Item) => string | undefined): string[] {
  const known = new Set<string>()
  for (const it of items) {
    if (it.kind !== 'verbe' && it.kind !== 'forme') continue
    const inf = verbOf(it)
    if (inf && data.verbs[inf] && cards.get(it.id)?.learnedAt) known.add(inf)
  }
  return [...known]
}

/** Une question entendue sur ce verbe, à cette case (il faut une question : eu ou nós). */
export function questionItem(v: VerbEntry, tense: string, person: number, data: VerbData, rng: Rng): DrillItem | null {
  const qs = phrasesFor(v, tense, person).filter((ph) => ph.q && ph.a)
  if (!qs.length) return null
  const phrase = qs[Math.floor(rng() * qs.length)]
  const { id, kind } = cardIdFor(v, tense, person, data)
  const answer = v.tenses[tense]?.[person] ?? phrase.ans
  return { inf: v.inf, tense, person, answer, cardId: id, kind, phrase, reply: true }
}

export interface LessonVerb {
  item: DrillItem
  /** Jamais vue : la réponse est d'abord montrée, puis demandée. */
  isNew: boolean
}

/**
 * Les questions de verbes d'une leçon : d'abord les formes à revoir (planning FSRS des cartes de verbes,
 * partagé avec la section Verbes), puis une forme clé nouvelle d'un verbe appris au hasard.
 */
export function lessonVerbItems(
  data: VerbData,
  known: string[],
  cards: Map<string, CardRecord>,
  rng: Rng,
  now = new Date(),
  /** Leçons à objectif (19/12) : seulement ces cartes (verbes appris et récités), jamais de forme nouvelle. */
  allowed?: Set<string>,
): LessonVerb[] {
  const verbs = shuffle(known.filter((inf) => data.verbs[inf]?.phrases), rng)
  if (!verbs.length) return []
  // Toutes les cases possibles, regroupées par carte (une carte « motif » vaut pour tout un groupe de verbes).
  const byCard = new Map<string, DrillItem[]>()
  for (const inf of verbs) {
    const v = data.verbs[inf]
    for (const [t, p] of KEY_CELLS) {
      const it = questionItem(v, t, p, data, rng)
      if (!it || (allowed && !allowed.has(it.cardId))) continue
      const l = byCard.get(it.cardId) ?? []
      l.push(it)
      byCard.set(it.cardId, l)
    }
  }
  const out: LessonVerb[] = []
  const usedVerbs = new Set<string>()
  const take = (opts: DrillItem[], isNew: boolean) => {
    const free = opts.filter((o) => !usedVerbs.has(o.inf))
    const it = (free.length ? free : opts)[Math.floor(rng() * (free.length || opts.length))]
    usedVerbs.add(it.inf)
    out.push({ item: { ...it, seen: (cards.get(it.cardId)?.correct ?? 0) > 0 }, isNew })
  }
  // 1. Formes à revoir, les plus en retard d'abord.
  const due = [...byCard.keys()]
    .filter((id) => {
      const c = cards.get(id)
      return c && isDue(c, now)
    })
    .sort((a, b) => new Date(cards.get(a)!.fsrs.due).getTime() - new Date(cards.get(b)!.fsrs.due).getTime())
  for (const id of due) {
    // Au moins une forme à revoir quand il y en a : une révision en retard passe avant une forme nouvelle.
    if (out.length >= Math.max(1, LESSON_VERBS - (hasNew() ? LESSON_NEW_VERBS : 0))) break
    take(byCard.get(id)!, false)
  }
  // 2. Une forme nouvelle : un verbe appris au hasard, sa première forme clé pas encore vue.
  function hasNew() {
    return !allowed && [...byCard.keys()].some((id) => !cards.has(id))
  }
  if (allowed) return out
  for (const inf of [...verbs.filter((x) => !usedVerbs.has(x)), ...verbs.filter((x) => usedVerbs.has(x))]) {
    if (out.length >= LESSON_VERBS || out.some((o) => o.isNew)) break
    const v = data.verbs[inf]
    for (const [t, p] of KEY_CELLS) {
      const { id } = cardIdFor(v, t, p, data)
      if (cards.has(id) || out.some((o) => o.item.cardId === id)) continue
      const it = byCard.get(id)?.find((o) => o.inf === inf)
      if (!it) continue
      usedVerbs.add(inf)
      out.push({ item: it, isNew: true })
      break
    }
  }
  return out
}

// ---------- Écoute éclair ----------

export type When = 'avant' | 'maintenant' | 'bientot'
export const WHEN_OF: Record<string, When> = { [P]: 'maintenant', [EC]: 'maintenant', [PS]: 'avant', [I]: 'avant', [FP]: 'bientot' }
export const WHEN_LABEL: Record<When, string> = { avant: 'Avant', maintenant: 'Maintenant', bientot: 'Bientôt' }

export interface FlashQ {
  text: string
  when: When
  tense: string
  inf: string
}

/** Toutes les phrases sans repère de ces verbes (Ele fez o jantar.), classées par moment. */
export function flashPool(data: VerbData, infs: string[]): FlashQ[] {
  const out: FlashQ[] = []
  for (const inf of infs) {
    const v = data.verbs[inf]
    for (const [tense, when] of Object.entries(WHEN_OF)) {
      for (const ph of v?.phrases?.[tense] ?? []) if (ph?.bare) out.push({ text: ph.bare, when, tense, inf })
    }
  }
  return out
}

/**
 * `n` phrases à classer, les trois moments à part égale, jamais deux fois le même verbe d'affilée.
 * Les verbes connus d'abord ; s'il y en a trop peu, les autres verbes complètent.
 */
export function flashQuestions(data: VerbData, known: string[], n: number, rng: Rng): FlashQ[] {
  let pool = flashPool(data, known)
  if (new Set(pool.map((q) => q.inf)).size < 4) pool = [...pool, ...flashPool(data, Object.keys(data.verbs).filter((v) => !known.includes(v)))]
  const by: Record<When, FlashQ[]> = { avant: [], maintenant: [], bientot: [] }
  for (const q of shuffle(pool, rng)) by[q.when].push(q)
  const out: FlashQ[] = []
  let order = shuffle<When>(['avant', 'maintenant', 'bientot'], rng)
  while (out.length < n) {
    let added = false
    for (const w of order) {
      if (out.length >= n) break
      const list = by[w]
      const k = list.findIndex((q) => q.inf !== out[out.length - 1]?.inf)
      if (k < 0) continue
      out.push(list.splice(k, 1)[0])
      added = true
    }
    if (!added) break
    order = shuffle(order, rng)
  }
  return out
}

// ---------- Réponse dite au micro ----------

const words = (s: string) =>
  stripAccents(normalize(s))
    .replace(/-/g, ' ')
    .replace(/[.,!?;:«»"…]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)

/**
 * La forme attendue a-t-elle été dite ? (mots consécutifs, sans tenir compte des accents :
 * la dictée écrit souvent « falamos » pour « falámos »).
 */
export function saidForm(transcripts: string[], ans: string): boolean {
  const want = words(ans)
  if (!want.length) return false
  return transcripts.some((t) => {
    const got = words(t)
    for (let i = 0; i + want.length <= got.length; i++) if (want.every((w, k) => got[i + k] === w)) return true
    return false
  })
}

/** Une autre forme du même verbe entendue (pour dire ce qui ne va pas) : fazemos au lieu de fizemos. */
export function heardOtherForm(transcripts: string[], v: VerbEntry, ans: string): string | null {
  const target = stripAccents(ans.split(/[\s-]/)[0].toLowerCase())
  const forms = new Map<string, string>()
  for (const [t, fs] of Object.entries(v.tenses)) if (t !== 'Impératif') for (const f of fs) if (f) forms.set(stripAccents(f.toLowerCase()), f)
  for (const t of transcripts) for (const w of words(t)) if (w !== target && forms.has(w)) return forms.get(w)!
  return null
}

/** Les choix de la version sans micro : la bonne forme, une autre personne, un autre moment. */
export function formChoices(item: DrillItem, v: VerbEntry, rng: Rng): string[] {
  const ans = item.phrase?.ans ?? item.answer
  const out = new Map<string, string>([[ans, ans]])
  const add = (f?: string | null) => {
    if (f && !out.has(f) && out.size < 4) out.set(f, f)
  }
  const cell = (t: string, p: number) => v.phrases?.[t]?.[p]?.ans ?? v.tenses[t]?.[p]
  // Même moment, autre personne (fizeste / fizemos), puis même personne, autres moments (faço / fazia).
  const persons = shuffle([0, 1, 2, 3, 4].filter((p) => p !== item.person), rng)
  add(cell(item.tense, persons[0]))
  for (const t of shuffle([P, PS, I, FP].filter((t) => t !== item.tense), rng)) add(cell(t, item.person))
  for (const p of persons.slice(1)) add(cell(item.tense, p))
  return shuffle([...out.values()], rng)
}

/** La question en français, sans réseau : « Hier, je… » devient « Hier, tu… (faire le dîner) ? ». */
export function questionFr(cue: string, gloss: string): string {
  const asked = cue.replace(/\bje…$/, 'tu…').replace(/\bj’…$/, 'tu…').replace(/\bnous…$/, 'vous…')
  return `${asked} (${gloss}) ?`
}

/** Questions « Réponds » sur le verbe de la leçon, une personne différente chacune (formes juste apprises). */
export function goalQuestions(data: VerbData, inf: string, tense: string, n: number, rng: Rng): DrillItem[] {
  const v = data.verbs[inf]
  if (!v) return []
  const out: DrillItem[] = []
  for (const p of shuffle([0, 1, 2, 3, 4], rng)) {
    if (out.length >= n) break
    const it = questionItem(v, tense, p, data, rng)
    if (it) out.push({ ...it, seen: true })
  }
  return out
}
