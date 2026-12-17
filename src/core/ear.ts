// Oreille portugaise : en portugais du Portugal, les voyelles sans accent tombent (« semana » se
// dit « s'mana »), le s final chuinte (« mais » → « maïch »), « ei » se dit « aï »… On entend une
// phrase déjà vue, on touche le mot entendu parmi trois (identification, le format qui marche le
// mieux en entraînement de l'oreille), puis on voit ce qu'on a vraiment entendu et la règle en une
// ligne (l'explication explicite double l'effet). Sans son : on lit « s'mana » et on retrouve le mot.
import data from '../data/oreille.json'
import type { Item } from './types'
import type { CardRecord } from './srs'
import { shuffle, type Rng } from './rng'

export interface EarWord {
  pt: string
  heard: string
  rule: string
}

export interface EarQ {
  /** Phrase entendue (phrase d'exemple d'un mot appris). */
  text: string
  /** Mot (ou groupe) à reconnaître, tel qu'écrit dans la phrase. */
  word: string
  /** Bonne réponse parmi `choices`. */
  answer: string
  heard: string
  /** Règle en une ligne. */
  rule: string
  /** Trois mots écrits, dont le bon, dans le désordre (deux pour une paire d'accent). */
  choices: string[]
  /** Paire d'accent (fábrica / fabrica) : on entend un mot seul. */
  pair?: boolean
}

export const EAR_WORDS: EarWord[] = data.words

/** Paire d'accent : deux mots qui ne diffèrent que par la syllabe forte (ou une voyelle ouverte/fermée). */
export interface EarPairWord {
  pt: string
  heard: string
  fr: string
}
export const EAR_PAIRS: [EarPairWord, EarPairWord][] = data.pairs as [EarPairWord, EarPairWord][]

/**
 * Question « paire d'accent » : on entend un des deux mots, on choisit lequel est écrit. La
 * réponse montre la syllabe forte des deux et leur sens.
 */
export function pairQuestion(rng: Rng, avoid: Set<string> = new Set()): EarQ {
  const ok = EAR_PAIRS.filter(([a, b]) => !avoid.has(a.pt) && !avoid.has(b.pt))
  const list = ok.length ? ok : EAR_PAIRS
  const pair = list[Math.floor(rng() * list.length)]
  const k = rng() < 0.5 ? 0 : 1
  const [a, b] = [pair[k], pair[1 - k]]
  return {
    text: a.pt,
    word: a.pt,
    answer: a.pt,
    heard: a.heard,
    rule: `${a.pt} = ${a.fr} · ${b.pt} « ${b.heard} » = ${b.fr}`,
    choices: shuffle([a.pt, b.pt], rng),
    pair: true,
  }
}
export const EAR_RULES: Record<string, string> = data.rules

/** Questions d'une Oreille portugaise dans une leçon. */
export const EAR_IN_LESSON = 5

const LETTER = 'A-Za-zÀ-ÿ'
function pattern(w: string): RegExp {
  return new RegExp(`(?<![${LETTER}\\-])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![${LETTER}\\-])`, 'i')
}

/** Position du mot dans la phrase (mot entier), -1 s'il n'y est pas. */
export function locate(text: string, w: string): number {
  return text.match(pattern(w))?.index ?? -1
}

/** Mot tel qu'il est écrit dans la phrase (majuscule comprise), ou null s'il n'y est pas. */
export function findIn(text: string, w: string): string | null {
  const m = text.match(pattern(w))
  return m ? m[0] : null
}

/** Mots de la liste qui sonnent ou s'écrivent un peu pareil, absents de la phrase. */
function distractors(target: EarWord, text: string, rng: Rng): string[] {
  const others = shuffle(
    EAR_WORDS.filter((w) => w.pt !== target.pt && !findIn(text, w.pt) && w.pt.includes(' ') === target.pt.includes(' ')),
    rng,
  )
  const score = (w: EarWord) => (w.pt[0] === target.pt[0] ? 2 : 0) + (w.rule === target.rule ? 1 : 0) + (Math.abs(w.pt.length - target.pt.length) <= 2 ? 1 : 0)
  return others
    .sort((a, b) => score(b) - score(a))
    .slice(0, 2)
    .map((w) => w.pt)
}

/**
 * Jusqu'à `n` questions tirées des phrases d'exemple des mots appris, un mot différent à chaque
 * fois et des règles variées. Liste vide s'il n'y a pas assez de matière (débutant).
 */
export function earQuestions(items: Item[], cards: Map<string, CardRecord>, n: number, rng: Rng): EarQ[] {
  const sentences = [...new Set(items.filter((it) => cards.get(it.id)?.learnedAt).map((it) => it.ex.pt))].filter((t) => t.split(/\s+/).length <= 10)
  const pool: { w: EarWord; text: string }[] = []
  for (const w of EAR_WORDS) {
    const found = sentences.filter((t) => findIn(t, w.pt))
    if (found.length) pool.push({ w, text: found[Math.floor(rng() * found.length)] })
  }
  if (pool.length < n) return []
  // Une règle à la fois, en tournant, pour varier les sons travaillés.
  const byRule = new Map<string, typeof pool>()
  for (const p of shuffle(pool, rng)) byRule.set(p.w.rule, [...(byRule.get(p.w.rule) ?? []), p])
  const rules = shuffle([...byRule.keys()], rng)
  const out: EarQ[] = []
  const usedText = new Set<string>()
  for (let round = 0; out.length < n && round < 20; round++) {
    for (const r of rules) {
      if (out.length >= n) break
      const list = byRule.get(r)!
      const k = list.findIndex((p) => !usedText.has(p.text))
      if (k < 0) continue
      const { w, text } = list.splice(k, 1)[0]
      const ds = distractors(w, text, rng)
      if (ds.length < 2) continue
      usedText.add(text)
      out.push({
        text,
        word: findIn(text, w.pt)!,
        answer: w.pt,
        heard: w.heard,
        rule: EAR_RULES[w.rule],
        choices: shuffle([w.pt, ...ds], rng),
      })
    }
  }
  if (out.length < n) return []
  // La dernière question est une paire d'accent (l'oreille rate souvent la syllabe forte).
  const kept = out.slice(0, n - 1)
  return [...kept, pairQuestion(rng, new Set(kept.flatMap((q) => q.choices)))]
}
