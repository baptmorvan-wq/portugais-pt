// Histoires du jour de Sardi : lecture facile faite presque uniquement de mots déjà appris.
// Chaque mot d'une histoire est relié à la construction (content/histoires_build.py) :
// - une liste d'identifiants du catalogue (connu si l'un d'eux est appris) ;
// - 0 : petit mot de grammaire, prénom ou mot transparent, toujours compris ;
// - 1 : mot hors du catalogue (« mot nouveau »), traduit au toucher.

export type StoryRef = string[] | 0 | 1

export interface StorySentence {
  pt: string
  fr: string
  /** Mots de la phrase, dans l'ordre, avec ce qu'ils utilisent du catalogue. */
  w: [string, StoryRef][]
}

export interface Story {
  id: string
  order: number
  title: string
  titleFr: string
  sentences: StorySentence[]
}

/**
 * Part de mots connus pour qu'une histoire soit proposée. La lecture facile marche à 95-98 %
 * de mots connus (Nation, Hu & Nation) ; à 90 %, chaque mot inconnu se traduit d'un toucher.
 */
export const STORY_MIN_COVERAGE = 0.9

export type WordState = 'known' | 'free' | 'unknown'

export function wordState(ref: StoryRef, known: (id: string) => boolean): WordState {
  if (ref === 0) return 'free'
  if (ref === 1) return 'unknown'
  return ref.some(known) ? 'known' : 'unknown'
}

export interface Coverage {
  /** Mots compris (appris + grammaire) sur le total. */
  ratio: number
  total: number
  /** Mots pas encore appris, sans doublon, dans l'ordre du texte. */
  unknown: string[]
}

export function coverage(story: Story, known: (id: string) => boolean): Coverage {
  let total = 0
  let ok = 0
  const unknown: string[] = []
  for (const s of story.sentences)
    for (const [t, ref] of s.w) {
      total++
      if (wordState(ref, known) === 'unknown') {
        const k = t.toLowerCase()
        if (!unknown.includes(k)) unknown.push(k)
      } else ok++
    }
  return { ratio: total ? ok / total : 0, total, unknown }
}

/**
 * Histoire à proposer : parmi celles pas encore lues et assez faciles, celle dont on connaît le
 * plus de mots (à égalité, la première dans l'ordre). Rien si aucune n'est assez facile.
 */
export function pickStory(stories: Story[], known: (id: string) => boolean, read: { has(id: string): boolean }, min = STORY_MIN_COVERAGE): Story | null {
  let best: { s: Story; r: number } | null = null
  for (const s of stories) {
    if (read.has(s.id)) continue
    const r = coverage(s, known).ratio
    if (r < min) continue
    if (!best || r > best.r + 1e-9 || (Math.abs(r - best.r) < 1e-9 && s.order < best.s.order)) best = { s, r }
  }
  return best?.s ?? null
}

/** L'histoire du jour reste la même toute la journée, même si de nouveaux mots sont appris entre-temps. */
export function storyOfDay(
  stories: Story[],
  known: (id: string) => boolean,
  read: { has(id: string): boolean },
  day: string,
  saved: { day: string; id: string } | null,
): Story | null {
  if (saved && saved.day === day) {
    const s = stories.find((x) => x.id === saved.id)
    if (s) return s
  }
  return pickStory(stories, known, read)
}
