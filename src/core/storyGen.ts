// Histoires générées par Sardi (étape 2 du plan « Élargir Fala à toute la langue ») : quand toutes
// les histoires écrites à la main sont lues, Sardi en écrit une avec les mots appris. Chaque
// proposition est vérifiée avant d'être montrée (Glandorf & Meurers 2024 : un LLM contrôle mal le
// niveau, il faut trier des candidats ; P3B3 2026 : les LLM penchent vers le portugais du Brésil) :
// - couverture en lemmes ≥ 95 % (mêmes règles que les histoires, core/lemmas.ts) ;
// - aucune tournure brésilienne de la liste noire ;
// - au moins 5 phrases.

import type { Annotator } from './lemmas'
import type { Story, StoryRef } from './stories'
import { coverage } from './stories'

export const GEN_MIN_COVERAGE = 0.95
export const GEN_MIN_SENTENCES = 5

export const STORY_GEN_PROMPT = `Tu écris une très courte histoire en portugais du Portugal (pt-PT, Lisbonne) pour un élève francophone de niveau A2.
Règles strictes :
- Uniquement du portugais européen : « estar a + infinitif » (jamais le gérondif), « tu » et la 3e personne, « autocarro », « telemóvel », « pequeno-almoço », « comboio », « casa de banho », « chamo-me » (pronom après le verbe dans les phrases affirmatives).
- Utilise PRESQUE UNIQUEMENT les mots de la liste donnée (et les petits mots de grammaire). Pas plus de 2 mots hors liste.
- Place naturellement les mots cibles demandés.
- 6 à 8 phrases courtes (5 à 12 mots), au présent ou au passé simple (pretérito perfeito), une petite situation de la vie quotidienne avec une chute.
- Personnages possibles : Inês, Tiago, Rui, a avó, o avô, Paul (un Français à Lisbonne).
Réponds UNIQUEMENT en JSON : {"title": "...", "titleFr": "...", "sentences": [{"pt": "...", "fr": "..."}]}`

export function storyGenRequest(words: string[], targets: string[], avoidTitles: string[]): string {
  return [
    `Mots connus (à utiliser) : ${words.join(', ')}`,
    `Mots cibles (à placer) : ${targets.join(', ')}`,
    avoidTitles.length ? `Sujets déjà faits, à éviter : ${avoidTitles.join(' ; ')}` : '',
  ]
    .filter(Boolean)
    .join('\n')
}

export interface GenDraft {
  title: string
  titleFr: string
  sentences: { pt: string; fr: string }[]
}

export function parseStoryDraft(raw: string): GenDraft | null {
  try {
    const m = raw.match(/\{[\s\S]*\}/)
    const d = JSON.parse(m ? m[0] : raw) as Partial<GenDraft>
    const sentences = (d.sentences ?? []).filter((s) => typeof s?.pt === 'string' && typeof s?.fr === 'string' && s.pt.trim() && s.fr.trim()).map((s) => ({ pt: s.pt.trim(), fr: s.fr.trim() }))
    if (!d.title || !d.titleFr || !sentences.length) return null
    return { title: String(d.title).trim(), titleFr: String(d.titleFr).trim(), sentences }
  } catch {
    return null
  }
}

/** Mot entier (lettres accentuées comprises). */
const word = (alts: string) => new RegExp(`(?<!\\p{L})(?:${alts})(?!\\p{L})`, 'iu')

/** Tournures du Brésil (ou absentes du pt-PT courant) : une seule suffit à rejeter l'histoire. */
const BRAZIL: RegExp[] = [
  word('ônibus|celular|trem|banheiro|café da manhã|geladeira|sorvete|xícara|garot[oa]s?|bacana|açougue|você|vocês'),
  // Gérondif progressif : « estou fazendo » (pt-PT : « estou a fazer »).
  /(?<!\p{L})(?:estou|está|estamos|estão|estás|estava|estavam|estive|esteve) +\p{L}+ndo(?!\p{L})/iu,
  // Pronom avant le verbe en début de phrase : « Me chamo » (pt-PT : « Chamo-me »).
  /(?:^|[.!?»]\s+)(?:me|te|lhe) +\p{L}+/iu,
]

export function brazilianisms(text: string): string[] {
  return BRAZIL.map((r) => text.match(r)?.[0]).filter((x): x is string => !!x)
}

export interface GenCheck {
  ok: boolean
  ratio: number
  brazil: string[]
  story: Story
}

/** Vérifie une proposition : couverture en lemmes, brésilianismes, longueur. */
export function checkDraft(d: GenDraft, an: Annotator, known: (id: string) => boolean, id: string): GenCheck {
  const story: Story = {
    id,
    order: 1000,
    title: d.title,
    titleFr: d.titleFr,
    sentences: d.sentences.map((s) => ({ pt: s.pt, fr: s.fr, w: an.annotate(s.pt) as [string, StoryRef][] })),
  }
  const ratio = coverage(story, known).ratio
  const brazil = brazilianisms(d.sentences.map((s) => s.pt).join(' '))
  return { ok: ratio >= GEN_MIN_COVERAGE && !brazil.length && d.sentences.length >= GEN_MIN_SENTENCES, ratio, brazil, story }
}

/** Meilleure proposition : d'abord celles qui passent, puis la mieux couverte. */
export function bestDraft(checks: GenCheck[]): GenCheck | null {
  const sorted = [...checks].sort((a, b) => Number(b.ok) - Number(a.ok) || b.ratio - a.ratio)
  return sorted[0]?.ok ? sorted[0] : null
}
