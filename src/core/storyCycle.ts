// Écouter d'abord (étape 2 du plan « Élargir Fala à toute la langue », 17/12) : une histoire pas
// encore lue s'écoute avant de se lire, en un cycle court inspiré du cycle métacognitif de
// Vandergrift & Goh : écoute sans texte → sens global → mots entendus (avec pièges sonores) →
// dictée d'une phrase → texte révélé. Aucune réponse n'est sanctionnée : c'est de l'entrée.
// Couverture : écoute guidée, texte révélé ensuite → 90 % suffisent (van Zeeland & Schmitt 2013).

import type { Story, StoryRef } from './stories'
import { normalize, stripAccents, levenshtein } from './text'
import { shuffle, type Rng } from './rng'

/** Choix du sens global : le titre français de l'histoire parmi deux autres. */
export function gistChoices(story: Story, all: Story[], rng: Rng): string[] {
  const others = shuffle(
    all.filter((s) => s.id !== story.id && s.titleFr !== story.titleFr),
    rng,
  )
    .slice(0, 2)
    .map((s) => s.titleFr)
  return shuffle([story.titleFr, ...others], rng)
}

export interface HeardChip {
  w: string
  /** Le mot est bien dans l'histoire. */
  inStory: boolean
}

const LETTERS = /^[a-záàâãçéêíóôõúü]+$/i
const content = (t: string, ref: StoryRef) => Array.isArray(ref) && t.length >= 4 && LETTERS.test(t)
const key = (t: string) => stripAccents(t.toLowerCase())

/** Mots du texte (catalogue, au moins 4 lettres), sans doublon, en minuscules. */
function storyWords(story: Story): string[] {
  const out: string[] = []
  for (const s of story.sentences) for (const [t, ref] of s.w) if (content(t, ref) && !out.some((o) => key(o) === key(t))) out.push(t.toLowerCase())
  return out
}

/** Ressemblance de son (grossière) : même début, longueur voisine. */
function sounds(a: string, b: string): number {
  const x = key(a)
  const y = key(b)
  let p = 0
  while (p < Math.min(x.length, y.length) && x[p] === y[p]) p++
  return p * 2 - Math.abs(x.length - y.length) - levenshtein(x, y) * 0.5
}

/**
 * Six mots à toucher : quatre de l'histoire, deux pièges qui leur ressemblent à l'oreille,
 * pris dans les autres histoires (donc des mots de même niveau). Null si l'histoire est trop courte.
 */
export function heardChips(story: Story, all: Story[], rng: Rng, n = 4, traps = 2): HeardChip[] | null {
  const mine = shuffle(storyWords(story), rng).slice(0, n)
  if (mine.length < n) return null
  const own = new Set(storyWords(story).map(key))
  const pool = [...new Set(all.filter((s) => s.id !== story.id).flatMap(storyWords))].filter((w) => !own.has(key(w)))
  const chosen: string[] = []
  for (const target of shuffle(mine, rng)) {
    if (chosen.length >= traps) break
    const best = pool.filter((w) => !chosen.includes(w)).sort((a, b) => sounds(b, target) - sounds(a, target))[0]
    if (best) chosen.push(best)
  }
  return shuffle([...mine.map((w) => ({ w, inStory: true })), ...chosen.map((w) => ({ w, inStory: false }))], rng)
}

/** Phrase de la dictée : courte (4 à 9 mots), de préférence vers la fin du récit. */
export function dictationIndex(story: Story): number {
  const n = (i: number) => story.sentences[i].pt.trim().split(/\s+/).length
  // Une seule phrase, sans réplique entre guillemets (plus simple à écrire sous la dictée).
  const plain = (i: number) => !/[«»"“”]/.test(story.sentences[i].pt) && !/[.!?]\s+\S/.test(story.sentences[i].pt.trim())
  for (let i = story.sentences.length - 1; i >= 0; i--) if (n(i) >= 4 && n(i) <= 9 && plain(i)) return i
  for (let i = story.sentences.length - 1; i >= 0; i--) if (n(i) >= 4 && n(i) <= 9) return i
  let best = 0
  for (let i = 1; i < story.sentences.length; i++) if (n(i) < n(best)) best = i
  return best
}

export interface DictationWord {
  t: string
  ok: boolean
}

/**
 * Dictée corrigée mot à mot (ponctuation et majuscules ignorées, accent oublié toléré) :
 * chaque mot de la phrase est marqué juste s'il se retrouve dans ce qui a été tapé, à sa place
 * ou presque.
 */
export function checkDictation(typed: string, target: string): { words: DictationWord[]; ratio: number } {
  const got = normalize(typed).split(' ').filter(Boolean).map(key)
  const want = target.split(/\s+/).filter(Boolean)
  let from = 0
  const words = want.map((t) => {
    const k = key(normalize(t))
    const at = got.slice(from, from + 3).findIndex((g) => g === k || (k.length >= 5 && levenshtein(g, k) <= 1))
    if (at >= 0) {
      from += at + 1
      return { t, ok: true }
    }
    return { t, ok: false }
  })
  return { words, ratio: want.length ? words.filter((w) => w.ok).length / want.length : 0 }
}
