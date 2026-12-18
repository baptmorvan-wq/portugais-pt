// Choix adaptatif du type d'exercice et construction des choix de réponse.
import type { ExerciseType, Item } from './types'
import type { SItem } from './session'
import { type Rng, pick, shuffle } from './rng'
import { normalize, stripAccents, tokenize } from './text'
import { imageOf, trapOf } from './images'
import { hintPlan, type HintPlan } from './hint'

export interface Capabilities {
  audio: boolean
  speech: boolean
  typing: boolean
  /** Parler à voix haute est possible (faux après « Je ne peux pas parler »). */
  voice?: boolean
}

export interface Exercise {
  type: ExerciseType
  item: Item
  prompt: string
  /** Texte à faire écouter (exercice d'écoute). */
  audio?: string
  /** Phrase avec un trou (cloze, conj). */
  sentence?: { before: string; after: string; fr: string }
  choices?: string[]
  answer: string
  /** Toutes les réponses acceptées (clavier, voix). */
  accepted: string[]
  /** Mots mélangés (exercice d'ordre). */
  tiles?: string[]
  /** Autres mots du cours : les taper tels quels reste une erreur (exercice écrit). */
  others?: string[]
  /** Réponses « presque » : proches du sens, comptées justes avec un rappel du mot attendu. */
  near?: string[]
  /** Image (emoji) à nommer à voix haute. */
  image?: string
  /** Faux ami : le sens qu'un francophone devine à tort. */
  trap?: string
  /** Indices progressifs propres à ce mot (exercice écrit). */
  hint?: HintPlan
}

const PROMPTS: Record<ExerciseType, string> = {
  pt2fr: 'Que veut dire ce mot ?',
  fr2pt: 'Comment dit-on en portugais ?',
  listen: 'Écoute : que veut dire ce mot ?',
  cloze: 'Complète la phrase',
  conj: 'Choisis la bonne forme',
  order: 'Remets les mots dans l’ordre',
  speak: 'Dis-le à voix haute',
  say: 'Dis-le de mémoire, puis vérifie',
  type: 'Écris en portugais',
  image: 'Nomme l’image à voix haute',
  trap: 'Que veut dire ce mot ?',
  phrase: 'Traduis en portugais',
}

export function canCloze(item: Item): boolean {
  return !!item.cloze && item.ex.pt.includes(item.cloze)
}

export function canOrder(item: Item): boolean {
  const n = tokenize(item.ex.pt).length
  return n >= 3 && n <= 8
}

/** Mots d'une phrase à remettre dans l'ordre, mélangés (aussi utilisé après « Je ne sais pas » à « Traduis en portugais »). */
export function orderTiles(pt: string, rng: Rng = Math.random): { answer: string; tiles: string[] } {
  // Ni majuscule ni ponctuation : elles indiqueraient le début et la fin de la phrase.
  const words = tokenize(pt)
    .map((w, i) => {
      const c = w.replace(/[.,!?;:«»"…¿¡]/g, '')
      return i === 0 ? c.charAt(0).toLowerCase() + c.slice(1) : c
    })
    .filter(Boolean)
  let tiles = shuffle(words, rng)
  for (let k = 0; k < 5 && words.length > 1 && tiles.join(' ') === words.join(' '); k++) tiles = shuffle(words, rng)
  return { answer: words.join(' '), tiles }
}

/** Choisit le type d'exercice selon l'avancement dans la session et la maîtrise du mot. */
export function chooseType(item: Item, si: SItem, stability: number, caps: Capabilities, rng: Rng): ExerciseType {
  // « Je connais déjà » : le prouver en le retrouvant de mémoire, sans indice.
  if (si.known && item.kind !== 'forme') return quietType('say', caps)
  const t = quietType(baseType(item, si, stability, caps, rng), caps)
  // Faux ami : la reconnaissance du sens devient un « piège » (sûr / pas sûr), dès la 2e rencontre.
  if (trapOf(item.id) && (t === 'pt2fr' || t === 'fr2pt') && !(si.isNew && si.correct === 0) && si.lastEx !== 'trap' && rng() < 0.7) return 'trap'
  // Mot qu'une image dit bien : « Dis-le » se fait parfois à partir de l'image, sans le français.
  if (imageOf(item.id) && t === 'say' && si.lastEx !== 'image' && rng() < 0.5) return 'image'
  return t
}

/**
 * Version du même exercice sans son ou sans voix (« Je ne peux pas écouter / parler ») :
 * l'écoute devient « lire le mot et choisir son sens », dire à voix haute devient l'écrire (ou le retrouver).
 */
export function quietType(t: ExerciseType, caps: Capabilities): ExerciseType {
  if (t === 'listen' && !caps.audio) return 'pt2fr'
  if ((t === 'say' || t === 'image' || t === 'speak') && caps.voice === false) return caps.typing ? 'type' : 'fr2pt'
  return t
}

function baseType(item: Item, si: SItem, stability: number, caps: Capabilities, rng: Rng): ExerciseType {
  const avoid = (list: ExerciseType[]) => {
    const filtered = list.filter((t) => t !== si.lastEx)
    return filtered.length ? filtered : list
  }
  const opts = (list: (ExerciseType | false)[]) => avoid(list.filter(Boolean) as ExerciseType[])

  if (item.kind === 'forme') {
    return pick(opts([canCloze(item) && 'conj', canCloze(item) && 'conj', 'pt2fr', caps.audio && 'listen', caps.speech && si.correct > 0 && 'speak']), rng)
  }

  // Rappel au réveil : retrouver le mot de mémoire et le dire, sans indice.
  if (si.wake && si.correct + si.errors === 0) return 'say'

  // Mot à réviser (comme le premier passage d'une carte Anki) : c'est ce premier exercice qui donne
  // la note au moteur FSRS. Il doit prouver qu'on retrouve le mot soi-même, pas qu'on le reconnaît
  // dans un QCM (rapport « Fala face à Anki », 07/12). Les QCM restent pour la suite de la séance,
  // l'entraînement libre et les mots appris il y a quelques heures.
  if (!si.isNew && !si.practice && !si.hot && si.correct + si.errors === 0) {
    return pick(opts(['say', 'say', caps.typing && 'type']), rng)
  }

  // Après une erreur : revenir à une reconnaissance simple (le sens en QCM seulement pour un mot tout neuf).
  if (si.errors > 0 && si.lastEx && si.correct < si.errors) {
    return pick(opts([si.isNew && 'pt2fr', 'fr2pt', caps.audio && 'listen']), rng)
  }

  // Échelle de progression (rapport « Comment le cerveau apprend les mots ») : reconnaître le sens
  // (pt→fr) seulement aux premières rencontres, puis reconnaître la forme, puis la retrouver soi-même
  // (dire, écrire). Dès le court terme (le lendemain), écrire et la phrase à trou entrent dans la
  // rotation : retrouver le mot soi-même, et le revoir dans son contexte (demande de Baptiste, 07/12).
  // Phrase à remettre en ordre : sur des mots déjà solides (elle fait surtout travailler la phrase).
  // La prononciation au micro reste un exercice à part, qui ne compte pas pour la mémoire.
  // Un nouveau mot se termine toujours par un vrai rappel (le dire, l'écrire) : il n'est validé
  // qu'une fois retrouvé soi-même (voir RECALL_TYPES dans core/session.ts).
  if (si.isNew) {
    if (si.correct === 0) return 'pt2fr'
    const last = si.needed <= 1 && !si.recalled
    if (last) return pick(opts(['say', 'say', caps.typing && 'type']), rng)
    if (si.correct === 1) return pick(opts([caps.audio && 'listen', 'fr2pt']), rng)
    return pick(opts(['fr2pt', 'say', 'say', caps.typing && 'type']), rng)
  }

  // À chaud (appris il y a quelques heures) : le retrouver soi-même, la trace est encore fraîche.
  if (si.hot) return pick(opts(['say', 'fr2pt', caps.audio && 'listen', caps.typing && 'type', canCloze(item) && 'cloze']), rng)

  // Mot difficile : surtout de la production (le retrouver soi-même), pas un simple QCM.
  if (si.hard) return pick(opts(['say', 'say', 'fr2pt', caps.typing && 'type', caps.audio && 'listen']), rng)

  // Révisions : le rappel actif « Dis-le, puis vérifie » est l'exercice principal.
  if (stability < 4) return pick(opts(['say', 'say', 'fr2pt', caps.audio && 'listen', caps.typing && 'type', caps.typing && 'type', canCloze(item) && 'cloze']), rng)
  if (stability < 21) {
    return pick(opts(['say', 'say', 'say', 'fr2pt', caps.audio && 'listen', caps.typing && 'type', canCloze(item) && 'cloze', caps.speech && 'speak']), rng)
  }
  return pick(opts(['say', 'say', 'say', caps.typing && 'type', caps.typing && 'type', 'fr2pt', canCloze(item) && 'cloze', canOrder(item) && 'order', caps.speech && 'speak']), rng)
}

const key = (s: string) => stripAccents(normalize(s))

/**
 * Difficulté des mauvaises réponses selon la solidité du mot :
 * - « facile » (mot nouveau ou fragile) : on évite les mots du même thème, qui se confondent
 *   entre eux quand on les apprend ensemble (Nakata & Suzuki 2019) ;
 * - « difficile » (mot bien ancré, stabilité ≥ 21 j) : au contraire, des mots du même thème,
 *   pour obliger à bien les distinguer.
 */
export type DistractorLevel = 'easy' | 'normal' | 'hard'

export function distractorLevel(isNew: boolean, stability: number): DistractorLevel {
  if (isNew || stability < 4) return 'easy'
  if (stability >= 21) return 'hard'
  return 'normal'
}

const shareTheme = (a: Item, b: Item) => a.themes.some((t) => b.themes.includes(t))

/** Sens français d'un mot (« Beau / joli » → beau, joli), sans les précisions entre parenthèses. */
function frMeanings(i: Item): string[] {
  return i.fr
    .replace(/\([^)]*\)/g, '')
    .split(/[/,;]/)
    .map((m) => key(m.replace(/[!?.…]/g, '')))
    .filter((m) => m.length > 1)
}

/** Même majuscule initiale que la réponse : sinon la casse trahit le bon choix. */
function sameCase(word: string, model: string): string {
  const up = model.charAt(0) !== model.charAt(0).toLowerCase()
  return (up ? word.charAt(0).toUpperCase() : word.charAt(0).toLowerCase()) + word.slice(1)
}

/** Choisit des mauvaises réponses plausibles, jamais synonymes de la bonne. */
export function distractors(
  item: Item,
  pool: Item[],
  field: 'pt' | 'fr' | 'cloze',
  n: number,
  rng: Rng,
  preferIds: Set<string> = new Set(),
  level: DistractorLevel = 'normal',
): string[] {
  const value = (i: Item) => (field === 'cloze' ? i.cloze ?? '' : i[field])
  const forbidden = new Set([key(value(item)), ...(item.alt ?? []).map(key), key(item.pt)])
  if (field === 'fr') forbidden.add(key(item.fr))
  const out: string[] = []
  const seen = new Set<string>()
  const add = (v: string) => {
    const k = key(v)
    if (!v || forbidden.has(k) || seen.has(k)) return
    seen.add(k)
    out.push(v)
  }
  if (field !== 'fr') for (const d of item.distractors ?? []) add(d)
  // Jamais un synonyme comme mauvaise réponse : ni un mot donné en variante (dans un sens
  // ou dans l'autre), ni un mot qui partage une des traductions françaises.
  const meanings = frMeanings(item)
  const altKeys = new Set((item.alt ?? []).map(key))
  const candidates = pool.filter(
    (p) =>
      p.id !== item.id &&
      !(p.alt ?? []).some((a) => key(a) === key(item.pt)) &&
      !altKeys.has(key(p.pt)) &&
      !frMeanings(p).some((m) => meanings.includes(m)),
  )
  let sameKind = shuffle(candidates.filter((p) => p.kind === item.kind), rng)
  if (level !== 'normal') {
    const near = sameKind.filter((p) => shareTheme(p, item))
    const far = sameKind.filter((p) => !shareTheme(p, item))
    sameKind = level === 'hard' ? [...near, ...far] : [...far, ...near]
  }
  // En mode « facile », un mot connu du même thème ne doit pas passer devant les autres.
  const preferred = sameKind.filter((p) => preferIds.has(p.id) && (level !== 'easy' || !shareTheme(p, item)))
  const others = shuffle(candidates.filter((p) => p.kind !== item.kind), rng)
  // Formes conjuguées : d'abord d'autres formes du même verbe, sinon « (dar) » trahit la réponse.
  const sameVerb = item.kind === 'forme' && item.verb ? sameKind.filter((p) => p.verb === item.verb) : []
  for (const p of [...sameVerb, ...preferred, ...sameKind, ...others]) {
    if (out.length >= n) break
    add(value(p))
  }
  return out.slice(0, n)
}

/** Formes de la même famille de verbes pour l'exercice de conjugaison. */
export function conjugationChoices(item: Item, paradigms: Record<string, string[]>, rng: Rng): string[] {
  const answer = item.cloze ?? item.pt
  // Ici les accents comptent : ficamos (présent) ≠ ficámos (passé).
  const k = (s: string) => normalize(s)
  const forms = new Map<string, string>()
  const add = (f: string) => {
    if (k(f) !== k(answer) && !forms.has(k(f))) forms.set(k(f), f)
  }
  for (const d of item.distractors ?? []) add(d)
  const family = item.verb ? paradigms[item.verb] ?? [] : []
  for (const f of shuffle(family, rng)) {
    if (forms.size >= 3) break
    add(f)
  }
  // Respecte la majuscule de début de phrase.
  const cap = /^[A-ZÀ-Ý]/.test(answer)
  const fix = (s: string) => (cap ? s.charAt(0).toUpperCase() + s.slice(1) : s.toLowerCase())
  return shuffle([answer, ...[...forms.values()].slice(0, 3).map(fix)], rng)
}

/** Réponses acceptées : le mot, ses synonymes, et la forme sans article ni « ? ». */
export function acceptedAnswers(item: Item): string[] {
  const out = new Set<string>()
  for (const a of [item.pt, ...(item.alt ?? [])]) {
    out.add(a)
    const bare = a.replace(/[?…]/g, '').trim()
    out.add(bare)
    out.add(bare.replace(/^(o|a|os|as|um|uma)\s+/i, ''))
  }
  return [...out].filter(Boolean)
}

export function buildExercise(
  type: ExerciseType,
  item: Item,
  pool: Item[],
  rng: Rng,
  paradigms: Record<string, string[]> = {},
  preferIds: Set<string> = new Set(),
  level: DistractorLevel = 'normal',
): Exercise {
  const accepted = acceptedAnswers(item)
  const base = { type, item, prompt: PROMPTS[type], accepted }
  switch (type) {
    case 'pt2fr':
      return { ...base, answer: item.fr, choices: shuffle([item.fr, ...distractors(item, pool, 'fr', 3, rng, preferIds, level)], rng) }
    case 'fr2pt':
      return { ...base, answer: item.pt, choices: shuffle([item.pt, ...distractors(item, pool, 'pt', 3, rng, preferIds, level)], rng) }
    // Écoute : on entend le mot et on choisit son sens. Reconnaître le son parmi des mots portugais
    // ne prouvait pas qu'on savait ce qu'il veut dire (remarque de Baptiste, 10/12).
    case 'listen':
      return { ...base, audio: item.pt, answer: item.fr, choices: shuffle([item.fr, ...distractors(item, pool, 'fr', 3, rng, preferIds, level)], rng) }
    case 'cloze':
    case 'conj': {
      const gap = item.cloze ?? item.pt
      const at = item.ex.pt.indexOf(gap)
      const sentence = { before: item.ex.pt.slice(0, at), after: item.ex.pt.slice(at + gap.length), fr: item.ex.fr }
      const choices =
        type === 'conj'
          ? conjugationChoices(item, paradigms, rng)
          : shuffle([gap, ...distractors(item, pool.filter((p) => p.cloze), 'cloze', 3, rng, preferIds, level).map((d) => sameCase(d, gap))], rng)
      return { ...base, sentence, answer: gap, choices, accepted: [gap] }
    }
    case 'order': {
      const { answer, tiles } = orderTiles(item.ex.pt, rng)
      return { ...base, answer, tiles, accepted: [answer] }
    }
    case 'type':
      return { ...base, answer: item.pt, others: pool.filter((p) => p.id !== item.id).flatMap(acceptedAnswers), near: item.near ?? [], hint: hintPlan(item, pool) }
    case 'speak':
    case 'say':
    case 'phrase':
      return { ...base, answer: item.pt }
    case 'image':
      return { ...base, answer: item.pt, image: imageOf(item.id) }
    case 'trap': {
      const trap = trapOf(item.id) ?? ''
      const others = distractors(item, pool, 'fr', 2, rng, preferIds, 'easy').filter((d) => key(d) !== key(trap))
      return { ...base, answer: item.fr, trap, choices: shuffle([item.fr, trap, ...others].filter(Boolean), rng) }
    }
  }
}
