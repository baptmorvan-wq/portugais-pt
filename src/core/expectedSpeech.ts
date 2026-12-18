// Dictée qui « sait » ce qu'on attend : l'exercice connaît la ou les réponses possibles, et la
// dictée se trompe surtout entre des mots qui sonnent presque pareil (pai / país, sábado passado /
// semana passada). On fait donc pencher la transcription vers la réponse attendue, sans jamais
// effacer une vraie faute : une autre réponse juste ou une erreur de l'élève doit rester visible.
//
// 3 étages, du plus sûr au plus fin :
// 1. Parmi les hypothèses de la dictée (jusqu'à 5), on affiche celle qui colle le mieux à l'attendu.
// 2. Un mot qui ne diffère d'un mot attendu que par les accents (ou une graphie qui se prononce
//    pareil : ç/ss, ch/x, z/s final) est écrit comme dans la réponse attendue.
// 3. En ligne, Sardi relit le texte (sans l'audio) et ne remplace que les mots qui sonnent
//    presque pareil qu'un mot attendu ET vont moins bien dans la phrase (platform/ai.ts).

import { compareSpeech, normalize, stripAccents } from './text'

/** Hypothèses de la dictée, celle qui colle le mieux à une réponse attendue en premier. */
export function rankAlternatives(alts: string[], expected: string[]): string[] {
  const list = alts.filter((a) => a.trim())
  if (list.length < 2 || !expected.some((e) => e.trim())) return list
  const score = (a: string) => compareSpeech([a], expected).score
  let best = 0
  let bestScore = score(list[0])
  for (let i = 1; i < list.length; i++) {
    const s = score(list[i])
    if (s > bestScore) {
      best = i
      bestScore = s
    }
  }
  return best ? [list[best], ...list.filter((_, i) => i !== best)] : list
}

/** Clé « ça se prononce pareil » : sans accents ni lettres muettes, graphies équivalentes réunies. */
export function soundKey(word: string): string {
  return stripAccents(word.toLowerCase().replace(/ç/g, 's'))
    .replace(/^h/, '')
    .replace(/ss/g, 's')
    .replace(/x/g, 'ch')
    .replace(/z$/, 's')
    .replace(/(.)\1/g, '$1')
}

const WORD = /[\p{L}][\p{L}'-]*/gu

/**
 * Écrit comme dans la réponse attendue les mots qui se prononcent exactement pareil (accents,
 * ç/ss…). Ne touche à rien d'autre : « falo » ne devient jamais « fala ».
 */
export function snapToExpected(text: string, expected: string[]): string {
  const byKey = new Map<string, Set<string>>()
  const words = new Set<string>()
  for (const e of expected)
    for (const w of normalize(e).match(WORD) ?? []) {
      words.add(w)
      if (w.length < 2) continue
      const k = soundKey(w)
      byKey.set(k, (byKey.get(k) ?? new Set()).add(w))
    }
  if (!byKey.size) return text
  return text.replace(WORD, (w) => {
    const lower = w.toLowerCase()
    if (words.has(lower)) return w
    const set = byKey.get(soundKey(w))
    // Deux mots attendus différents pour le même son (e / é) : on ne choisit pas.
    if (!set || set.size !== 1) return w
    const e = [...set][0]
    return w[0] === w[0].toUpperCase() && w[0] !== w[0].toLowerCase() ? e[0].toUpperCase() + e.slice(1) : e
  })
}

/** Étages 1 et 2 : le texte à afficher, et les hypothèses rangées (pour la vérification). */
export function biasTranscripts(alts: string[], expected: string[]): string[] {
  const ranked = rankAlternatives(alts, expected)
  if (!ranked.length) return ranked
  const first = snapToExpected(ranked[0], expected)
  return first === ranked[0] ? ranked : [first, ...ranked]
}

/** Le texte dicté correspond déjà à une réponse attendue : inutile de demander à Sardi. */
export function matchesExpected(text: string, expected: string[]): boolean {
  return !!text.trim() && expected.some((e) => e.trim()) && compareSpeech([text], expected).score >= 1
}

// ---------- Étage 3 : relecture par Sardi (texte seulement) ----------

export const DICTATION_FIX_PROMPT = `Tu relis une dictée vocale faite par le téléphone. Un élève francophone (niveau A2) répond à voix haute en portugais du Portugal (pt-PT) dans un exercice. Tu n'as PAS l'audio, seulement le texte reconnu.
La dictée confond souvent des mots qui se PRONONCENT presque pareil, par exemple : « pai » / « país », « sábado passado » / « semana passada », « avó » / « avô », « mas » / « mais », « há » / « à », « pelo » / « pêlo », « sede » / « cede », « está » / « esta ».
On te donne la ou les réponses attendues par l'exercice (des exemples : l'élève a le droit de répondre autre chose).
Règle : remplace un mot ou un petit groupe de mots reconnu par celui de la réponse attendue SEULEMENT si :
1. les deux se prononcent de façon très proche en pt-PT (mêmes sons principaux, même nombre de syllabes à une près) ;
2. ET le mot reconnu a moins de sens dans la phrase ou par rapport à la question.
Ne change RIEN d'autre :
- une autre terminaison du même verbe (falo / fala / falei, fui / foi) ou un autre accord (bonito / bonita) n'est PAS une erreur de dictée : garde-la, c'est peut-être une faute de l'élève et on va la corriger ensuite ;
- un mot qui ne sonne pas comme le mot attendu reste tel quel, même s'il est faux ;
- ne complète rien, n'ajoute ni ne retire de mot, ne traduis rien, ne corrige pas la grammaire.
Garde la ponctuation et les majuscules du texte reconnu. Réponds uniquement par le texte final, sans guillemets ni commentaire.`

export function dictationFixRequest(heard: string, expected: string[], question?: string): string {
  return [
    question ? `Question ou consigne : ${question}` : '',
    `Réponse(s) attendue(s) : ${expected.filter((e) => e.trim()).join(' / ')}`,
    `Texte reconnu par la dictée : ${heard}`,
  ]
    .filter(Boolean)
    .join('\n')
}

/**
 * Garde-fou sur la relecture : même nombre de mots (à un près) et au moins la moitié des mots
 * inchangés, sinon Sardi a réécrit la phrase et on garde la dictée.
 */
export function acceptFix(heard: string, fixed: string): string | null {
  const f = fixed.trim().replace(/^["«“]\s*|\s*["»”]$/g, '').trim()
  if (!f) return null
  const a = normalize(heard).split(' ').filter(Boolean)
  const b = normalize(f).split(' ').filter(Boolean)
  if (!a.length || Math.abs(a.length - b.length) > 1) return null
  const pool = [...b]
  let same = 0
  for (const w of a) {
    const i = pool.indexOf(w)
    if (i >= 0) {
      same++
      pool.splice(i, 1)
    }
  }
  if (same < Math.ceil(a.length / 2) && a.length > 2) return null
  if (normalize(f) === normalize(heard)) return null
  return f
}
