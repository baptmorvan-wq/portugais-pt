// Traduire une phrase française en portugais (demande de Baptiste, 16/12) : faire UTILISER les mots
// appris, pas seulement les reconnaître. Règles tirées du rapport « Utiliser les mots appris au
// quotidien » (16/12) :
// - jamais sur un mot neuf (écrire une phrase avec un mot tout juste découvert nuit à sa forme,
//   Barcroft 2004) : seulement après un rappel réussi un autre jour que celui où il a été appris ;
// - la phrase remplace le premier exercice du mot dans la leçon (pas d'écran en plus) ;
// - 3 au plus par leçon, jamais en tout début, espacées ;
// - une seule cible par phrase ; toute traduction correcte en pt-PT est acceptée ;
// - indice + un 2e essai si la cible est fausse, puis correction minimale et une note d'une ligne.
// - (18/12, remarque de Baptiste) tous les autres mots de la phrase sont des mots déjà appris :
//   jamais un mot jamais vu à traduire. Sinon la phrase n'est pas proposée.

import type { CardRecord } from './srs'
import type { Item } from './types'
import type { SItem, SessionState } from './session'
import { normalize, stripAccents } from './text'
import type { Annotator } from './lemmas'
import { wordState } from './stories'

/** Phrases au plus par leçon (les leçons ont été raccourcies le 16/12 : on ne les rallonge pas). */
export const PHRASES_PER_SESSION = 2
/** Pas de phrase avant cette étape de la leçon (on commence par des rappels rapides). */
export const PHRASE_FIRST_STEP = 2
/** Étapes minimum entre deux phrases (jamais deux d'affilée). */
export const PHRASE_GAP = 3

const day = (d: Date | string | number) => new Date(d).toDateString()

/**
 * Le mot peut-il passer en phrase ? Appris un autre jour qu'aujourd'hui, revu avec succès depuis
 * (au moins un rappel réussi après la nuit), dernière réponse juste.
 */
export function phraseReady(card: CardRecord | undefined, now = new Date()): boolean {
  if (!card?.learnedAt || card.easy) return false
  if (day(card.learnedAt) === day(now)) return false
  if (card.lastCorrect === false) return false
  // « Je connais déjà » confirmé : le rappel de confirmation compte déjà comme le premier.
  if (card.known) return true
  return (card.fsrs.reps ?? 0) >= 2
}

/** Le mot a une phrase d'exemple utilisable (française et portugaise, assez longue). */
export function hasPhrase(item: Item): boolean {
  if (item.kind === 'forme' || item.custom) return false
  const fr = item.ex?.fr?.trim() ?? ''
  const pt = item.ex?.pt?.trim() ?? ''
  return fr.split(/\s+/).length >= 3 && pt.split(/\s+/).length >= 3
}

/**
 * Mots de la phrase portugaise jamais appris (les petits mots de grammaire, les mots transparents et
 * les noms propres comptent comme compris, comme dans les histoires). Il faudrait les traduire sans
 * les avoir jamais vus : une telle phrase n'est pas proposée.
 */
export function unknownWords(pt: string, an: Annotator, known: (id: string) => boolean): string[] {
  return an
    .annotate(pt)
    .filter(([w, ref]) => wordState(ref, known) === 'unknown' && !CONTRACTIONS.has(w.toLowerCase()))
    .map(([w]) => w)
}

/** Contractions de grammaire (em/de + este, isso, aqui…) : de petits mots, comme « dele » ou « aqui ». */
const CONTRACTIONS = new Set(
  ['em', 'de'].flatMap((p) =>
    ['este', 'esta', 'estes', 'estas', 'esse', 'essa', 'esses', 'essas', 'aquele', 'aquela', 'aqueles', 'aquelas', 'isto', 'isso', 'aquilo', 'aqui', 'ali', 'aí'].map((w) =>
      (p === 'em' ? 'n' : 'd') + w,
    ),
  ),
)

/**
 * Cette étape de la leçon peut-elle être une phrase à traduire, pour ce mot ?
 * `sourceOk` : il existe une phrase faite uniquement de mots appris (l'exemple, ou une phrase que
 * Sardi pourra inventer avec ces mots).
 */
export function phraseSlot(s: SessionState, si: SItem, item: Item, card: CardRecord | undefined, canAnswer: boolean, now = new Date(), sourceOk = true): boolean {
  if (s.mode !== 'review' || !canAnswer || !sourceOk) return false
  if (si.isNew || si.hot || si.wake || si.known || si.correct + si.errors > 0) return false
  const done = s.phrases ?? []
  if (done.length >= PHRASES_PER_SESSION) return false
  if (s.step < PHRASE_FIRST_STEP) return false
  if (done.length && s.step - done[done.length - 1] < PHRASE_GAP) return false
  return hasPhrase(item) && phraseReady(card, now)
}

/** Une phrase à traduire : la française montrée, la portugaise de référence. */
export interface PhraseSource {
  fr: string
  pt: string
  /** Phrase nouvelle inventée par Sardi (sinon : l'exemple du mot). */
  fresh?: boolean
}

// ---------- Verdict de Sardi ----------
export type TargetUse = 'ok' | 'absente' | 'fausse'
export interface PhraseVerdict {
  /** La phrase entière est-elle correcte en pt-PT ? */
  sentence: 'juste' | 'peu_naturel' | 'partiel' | 'faux'
  /** Le mot révisé est-il employé, et bien ? */
  target: TargetUse
  /** Forme seulement brésilienne employée. */
  brazil: boolean
  /** Phrase de l'élève corrigée au minimum (vide si rien à corriger). */
  fixed: string
  /** Indice court pour le 2e essai, sans donner le mot. */
  hint: string
  /** Une ligne : ce qui va, ou le contraste français / portugais. */
  note: string
  /** Autres façons correctes de le dire en pt-PT. */
  variants: string[]
}

export const PHRASE_JUDGE_PROMPT = `Tu corriges la TRADUCTION d'une phrase française vers le portugais du Portugal (pt-PT), écrite (ou dictée puis relue) par un élève francophone de niveau A2.
L'exercice sert à réviser UN mot précis (« mot cible »). La « traduction de référence » n'est qu'UNE traduction possible : toute traduction correcte et fidèle en pt-PT est JUSTE, même si elle emploie d'autres mots ou un autre ordre.
Règles :
- Norme du Portugal uniquement. Formes seulement brésiliennes (« estou fazendo » au lieu de « estou a fazer », « você » pour tutoyer, « me dá » au lieu de « dá-me », ônibus, trem, café da manhã, celular, banheiro…) : bresil = true, ce n'est pas une faute de sens.
- Sois indulgent avec : accents manquants, majuscules, ponctuation, une petite faute de frappe.
- « cible » : "ok" si le mot cible (ou une de ses formes conjuguées / accordées, ou une variante donnée) est présent et bien employé ; "absente" si la phrase l'évite (synonyme, tournure) ; "fausse" s'il est mal employé ou mal formé (mauvaise préposition, faux ami, mauvaise conjugaison, mauvais accord).
- « corrige » : la phrase DE L'ÉLÈVE avec le MINIMUM de changements pour qu'elle soit correcte. Garde ses mots et son ordre. Si elle est déjà correcte, renvoie une chaîne vide. Ne la réécris jamais dans un portugais « plus joli ».
- « indice » : si cible n'est pas "ok", un indice très court en français (6 mots max) qui ne donne PAS le mot : « préposition ? », « faux ami », « pense au mot pour avoir envie », « place du pronom »… Sinon chaîne vide.
- « note » : UNE phrase courte en français. S'il y a une erreur, explique le contraste avec le français (ex. « En français on dit avoir hâte, en portugais mal posso esperar. »). Si tout est juste, un mot d'encouragement précis.
- « variantes » : 0 à 2 autres traductions correctes en pt-PT, différentes de celle de l'élève.
Réponds UNIQUEMENT avec ce JSON :
{"phrase": "juste" | "peu_naturel" | "partiel" | "faux", "cible": "ok" | "absente" | "fausse", "bresil": true ou false, "corrige": "...", "indice": "...", "note": "...", "variantes": ["..."]}`

export function phraseJudgeRequest(src: PhraseSource, item: Item, given: string, attempt: number): string {
  const alts = item.alt?.length ? ` (variantes acceptées : ${item.alt.join(', ')})` : ''
  return [
    `Phrase française : ${src.fr}`,
    `Mot cible : ${item.pt}${alts}, sens : ${item.fr}`,
    `Traduction de référence (une parmi d'autres) : ${src.pt}`,
    `Traduction de l'élève${attempt > 1 ? ' (2e essai, après un indice)' : ''} : ${given}`,
  ].join('\n')
}

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '')

/** Lit le JSON de Sardi (parfois entouré de ```json). Null si illisible. */
export function parsePhraseVerdict(raw: string): PhraseVerdict | null {
  const m = raw.match(/\{[\s\S]*\}/)
  if (!m) return null
  try {
    const d = JSON.parse(m[0]) as Record<string, unknown>
    const target = d.cible === 'ok' || d.cible === 'absente' || d.cible === 'fausse' ? d.cible : null
    const sentence = d.phrase === 'juste' || d.phrase === 'peu_naturel' || d.phrase === 'partiel' || d.phrase === 'faux' ? d.phrase : null
    if (!target || !sentence) return null
    return {
      sentence,
      target,
      brazil: d.bresil === true,
      fixed: str(d.corrige),
      hint: str(d.indice),
      note: str(d.note),
      variants: Array.isArray(d.variantes) ? d.variantes.map(str).filter(Boolean).slice(0, 2) : [],
    }
  } catch {
    return null
  }
}

// ---------- Nouvelle phrase inventée par Sardi (pour ne pas toujours retraduire l'exemple) ----------
export const PHRASE_MAKER_PROMPT = `Tu prépares un exercice de traduction pour un élève francophone de niveau A2 qui apprend le portugais du Portugal (pt-PT).
On te donne un mot portugais (« mot cible ») et la liste des mots portugais qu'il a déjà appris. Invente UNE phrase française naturelle de la vie quotidienne, de 4 à 10 mots, dont la traduction en portugais du Portugal demande forcément ce mot (pas de synonyme facile).
RÈGLE ABSOLUE : la traduction portugaise n'utilise QUE le mot cible, des mots de la liste (conjugués ou accordés si besoin) et des petits mots de grammaire (articles, prépositions, pronoms, não, que, e, mas, muito, também, já, aqui…). Aucun autre nom, verbe, adjectif ou adverbe : l'élève ne l'a jamais vu. Une phrase courte et simple vaut mieux qu'un mot inconnu. Tutoiement. Si les mots le permettent, une situation de la vie au Portugal.
Donne aussi sa traduction en portugais du Portugal (norme pt-PT : « estar a + infinitif », pronoms après le verbe « dá-me », autocarro, pequeno-almoço…).
Réponds UNIQUEMENT avec ce JSON : {"fr": "phrase française", "pt": "traduction pt-PT"}`

export function phraseMakerRequest(item: Item, avoid: string[], known: string[] = []): string {
  return [
    `Mot cible : ${item.pt}, sens : ${item.fr}`,
    `Mots appris (les seuls permis en plus du mot cible et de la grammaire) : ${known.join(', ')}`,
    `Exemple déjà connu (à ne pas reprendre) : ${item.ex.fr}`,
    ...avoid.map((a) => `Déjà utilisée : ${a}`),
  ].join('\n')
}

export function parsePhraseSource(raw: string, item: Item): PhraseSource | null {
  const m = raw.match(/\{[\s\S]*\}/)
  if (!m) return null
  try {
    const d = JSON.parse(m[0]) as { fr?: unknown; pt?: unknown }
    const fr = str(d.fr)
    const pt = str(d.pt)
    if (fr.split(/\s+/).length < 3 || pt.split(/\s+/).length < 2 || fr.length > 140) return null
    if (normalize(fr) === normalize(item.ex.fr)) return null
    return { fr, pt, fresh: true }
  } catch {
    return null
  }
}

// ---------- Sans Sardi (pas de clé, pas de réseau) ----------
const words = (s: string) =>
  stripAccents(normalize(s))
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean)

/** Même phrase que la référence, aux accents, majuscules et ponctuation près. */
export function sameAsReference(given: string, ref: string): boolean {
  return words(given).join(' ') === words(ref).join(' ')
}

// ---------- Correction minimale : ce qui change entre la phrase de l'élève et la phrase corrigée ----------
export type DiffPart = { text: string; op: 'same' | 'del' | 'add' }

/** Différence mot à mot (plus longue sous-suite commune), en ignorant accents et majuscules pour l'alignement. */
export function wordDiff(a: string, b: string): DiffPart[] {
  const A = a.trim().split(/\s+/).filter(Boolean)
  const B = b.trim().split(/\s+/).filter(Boolean)
  const k = (w: string) => normalize(w).replace(/[.,!?;:«»"…]/g, '')
  const n = A.length
  const m = B.length
  const L: number[][] = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0))
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = k(A[i]) === k(B[j]) ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1])
  const out: DiffPart[] = []
  const push = (text: string, op: DiffPart['op']) => {
    const last = out[out.length - 1]
    if (last && last.op === op) last.text += ' ' + text
    else out.push({ text, op })
  }
  let i = 0
  let j = 0
  while (i < n && j < m) {
    if (k(A[i]) === k(B[j])) {
      push(B[j], 'same')
      i++
      j++
    } else if (L[i + 1][j] >= L[i][j + 1]) push(A[i++], 'del')
    else push(B[j++], 'add')
  }
  while (i < n) push(A[i++], 'del')
  while (j < m) push(B[j++], 'add')
  return out
}

/** Temps donné au moteur FSRS : juste du premier coup = « Bien », brésilianisme seul = « Difficile ». */
export const PHRASE_GOOD_MS = 5000
export const PHRASE_HARD_MS = 13000

// ---------- Phrases déjà faites pour un mot (pour en proposer une nouvelle la fois suivante) ----------
const SEEN_KEY = 'fala.phrasesSeen'
export function seenPhrases(id: string): string[] {
  try {
    const all = JSON.parse(localStorage.getItem(SEEN_KEY) ?? '{}') as Record<string, string[]>
    return Array.isArray(all[id]) ? all[id] : []
  } catch {
    return []
  }
}
export function markPhraseSeen(id: string, fr: string) {
  try {
    const all = JSON.parse(localStorage.getItem(SEEN_KEY) ?? '{}') as Record<string, string[]>
    all[id] = [...(all[id] ?? []).filter((x) => x !== fr), fr].slice(-4)
    localStorage.setItem(SEEN_KEY, JSON.stringify(all))
  } catch {
    /* rien */
  }
}
