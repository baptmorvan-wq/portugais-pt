// Moteur de session : fait découvrir les mots un par un, les fait retravailler
// sous plusieurs formes et fait revenir plus vite ceux qui posent problème.
// État 100 % sérialisable pour pouvoir reprendre une session interrompue.

import type { DrillItem } from './verbDrill'
import type { FlashQ } from './lessonVerbs'
import type { EarQ } from './ear'
import type { ListenQ, SprintQ } from './strand'
import type { LessonBudget } from './lessonTime'
import type { LessonGoal, VerbPair } from './verbGoal'

export type SessionMode = 'review' | 'learn'

/** Exercices glissés dans la leçon (hors catalogue de mots) : question entendue, écoute éclair ou oreille portugaise. */
export type LessonExtra =
  | { kind: 'verb'; item: DrillItem; isNew: boolean; at: number; done: boolean }
  | { kind: 'flash'; qs: FlashQ[]; at: number; done: boolean }
  | { kind: 'ear'; qs: EarQ[]; at: number; done: boolean }
  /** Volet du jour (core/strand.ts) : écouter deux phrases d'une histoire et en choisir le sens. */
  | { kind: 'listen'; qs: ListenQ[]; title: string; storyId: string; at: number; done: boolean }
  /** Volet du jour : sprint chronométré sur des mots solides (fluidité). */
  | { kind: 'sprint'; qs: SprintQ[]; at: number; done: boolean }
  /** Leçon Verbe (19/12) : apprendre un verbe à un temps (règle si nouvelle, tableau, oreille, reconstruire, réciter). */
  | { kind: 'learn'; pair: VerbPair; rule?: string; at: number; done: boolean }
  /** Verbes appris un autre jour : les réciter de mémoire avant de les pratiquer dans des phrases. */
  | { kind: 'recite'; pairs: VerbPair[]; at: number; done: boolean }

export interface SItem {
  id: string
  isNew: boolean
  /** Bonnes réponses encore nécessaires avant de valider le mot. */
  needed: number
  correct: number
  errors: number
  /** Nombre d'étapes avant de pouvoir revoir ce mot. */
  cooldown: number
  introduced: boolean
  done: boolean
  firstCorrect?: boolean
  firstMs?: number
  /** Type du premier exercice (reconnaissance ou production). */
  firstType?: string
  /** Une fiche de rappel doit précéder le prochain exercice. */
  remind: boolean
  lastEx?: string
  /** Mot difficile : il doit être réussi 2 fois, sous des formes différentes. */
  hard?: boolean
  /** Mot déjà appris repris pour s'entraîner (pas à réviser) : le planning ne bouge pas. */
  practice?: boolean
  /** Mot appris il y a quelques heures, revu « à chaud » : comme l'entraînement, le planning ne bouge pas. */
  hot?: boolean
  /** Premier rappel après la nuit (appris la veille) : on le retrouve de mémoire, en début de leçon. */
  wake?: boolean
  /** « Je connais déjà » : un seul rappel pour le confirmer ; raté, il redevient un mot nouveau. */
  known?: boolean
  /** Nouveau mot retrouvé de mémoire au moins une fois (dit, écrit ou nommé), pas seulement reconnu. */
  recalled?: boolean
  /** Retrouvé grâce à un indice (une lettre) : pas su, noté « Difficile » au mieux. */
  hinted?: boolean
}

export interface SessionState {
  mode: SessionMode
  /** Leçon d'entraînement libre (mode « review ») : ne modifie pas le planning des révisions. */
  practice?: boolean
  /** Leçon du jour : révisions + entraînement + quelques nouveaux mots. */
  lesson?: boolean
  createdAt: number
  items: SItem[]
  /** Nouveaux mots pas encore introduits (ordre de priorité). */
  pending: string[]
  /** Objectif de nouveaux mots (Infinity = sans limite). */
  target: number
  step: number
  /** Nombre maximum de nouveaux mots « en cours » en même temps. */
  maxActive: number
  lastMatchStep: number
  /** Verbes de la leçon du jour : chacun arrive quand la leçon atteint son étape `at`. */
  extras?: LessonExtra[]
  /**
   * Prochains mots nouveaux proposés au tri « Je connais déjà » avant la leçon
   * (vidé une fois le tri fait ou passé).
   */
  triage?: string[]
  /** Étapes où une phrase à traduire a été faite (voir core/phrase.ts). */
  phrases?: number[]
  /** Objectif de la leçon, annoncé par Sardi au début (19/12). */
  goal?: LessonGoal
  /** L'écran d'objectif a été vu (une leçon reprise ne le remontre pas). */
  goalShown?: boolean
}

export type Step =
  | { kind: 'intro'; id: string }
  | { kind: 'reminder'; id: string }
  | { kind: 'exercise'; id: string }
  | { kind: 'match'; ids: string[] }
  | { kind: 'extra'; index: number }
  | { kind: 'triage'; ids: string[] }
  | { kind: 'done' }

export const NEW_REPS = 3 // un nouveau mot doit être réussi 3 fois, sous des formes différentes
export const REVIEW_REPS = 1
export const COOLDOWN_OK = 2
export const COOLDOWN_KO = 2
export const HARD_REPS = 2
/**
 * Exercices où l'on retrouve le mot soi-même (production). Un nouveau mot n'est validé qu'après
 * au moins un de ceux-là : reconnaître dans un QCM ne prouve pas qu'on saura le dire.
 */
export const RECALL_TYPES = new Set(['say', 'type', 'image', 'phrase'])
/** Plafond de bonnes réponses d'un nouveau mot si aucun rappel n'est possible (ni voix ni clavier). */
const MAX_NEW_CORRECT = NEW_REPS + 2
/** Étapes entre la fiche d'un nouveau mot et son premier exercice (s'il y a autre chose à faire entre). */
export const INTRO_GAP = 1
/** Écart minimal entre deux exercices de paires. */
export const MATCH_EVERY = 14

function sitem(id: string, isNew: boolean, hard = false): SItem {
  return {
    id,
    isNew,
    ...(hard && !isNew ? { hard: true } : {}),
    needed: isNew ? NEW_REPS : hard ? HARD_REPS : REVIEW_REPS,
    correct: 0,
    errors: 0,
    cooldown: 0,
    introduced: !isNew,
    done: false,
    remind: false,
  }
}

/**
 * Session de révision. `resumeNew` : mots découverts lors d'une session
 * interrompue mais pas encore validés — on les revoit (avec leur fiche).
 * `hard` : mots difficiles, qui doivent être réussis 2 fois au lieu d'une.
 */
export function createReviewSession(dueIds: string[], resumeNew: string[] = [], now = Date.now(), hard: Set<string> = new Set()): SessionState {
  const items = [
    ...resumeNew.map((id) => ({ ...sitem(id, true), introduced: false })),
    ...dueIds.filter((id) => !resumeNew.includes(id)).map((id) => sitem(id, false, hard.has(id))),
  ]
  return { mode: 'review', createdAt: now, items, pending: [], target: 0, step: 0, maxActive: 3, lastMatchStep: 0 }
}

/** Leçon d'entraînement libre sur des mots déjà appris (voir core/practice.ts). */
export function createPracticeSession(ids: string[], now = Date.now(), hard: Set<string> = new Set()): SessionState {
  return { ...createReviewSession(ids, [], now, hard), practice: true }
}

/** Nouveaux mots par leçon : 3 → 2 le 18/12 (leçons plus courtes ; le plafond du jour ne change pas). */
export const LESSON_NEW = 2
/**
 * Le soir, autant de nouveaux mots que le jour : il y en avait un de plus (la nuit qui suit l'installe),
 * retiré le 16/12 pour raccourcir les leçons. Remonter cette valeur pour remettre le bonus du soir.
 */
export const LESSON_NEW_EVENING = 2
export const EVENING_HOUR = 18
/** Leçons raccourcies le 16/12 (8 → 5 révisions, 7 → 5 anciens mots au minimum), puis le 18/12 (5 → 4 révisions, 5 → 4 anciens mots). */
export const LESSON_REVIEWS = 4
export const LESSON_MIN_OLD = 4
/** Mots appris dans les dernières heures repris à chaud dans une leçon. */
export const LESSON_HOT = 3
/** Leçon calibrée en temps : plafond de mots déjà appris, même si tout va très vite. */
export const LESSON_MAX_OLD = 30
/** Leçon calibrée en temps : révisions gardées avant un 2e nouveau mot, s'il y en a en attente. */
export const LESSON_MIN_REVIEWS = 3

export interface LessonParts {
  due: string[]
  practice: string[]
  resume: string[]
  fresh: string[]
  /** Mots appris il y a quelques heures (pas encore de nuit) : révision à chaud. */
  hot?: string[]
  /** Parmi `due`, les mots appris la veille : premier rappel après la nuit. */
  wake?: string[]
  /** Prochains mots nouveaux, plus nombreux que `fresh`, proposés au tri « Je connais déjà ». */
  triage?: string[]
}

/** Mots proposés au tri « Je connais déjà ». */
export const TRIAGE_SIZE = 8

/**
 * Leçon : les mots à réviser (au plus 5), les mots de la veille d'abord (rappel au réveil),
 * puis les mots appris dans les dernières heures (à chaud), complétés par des mots déjà
 * appris à retravailler, et quelques nouveaux mots (ceux commencés et pas validés en premier).
 */
export function createLesson(
  parts: LessonParts,
  now = Date.now(),
  hard: Set<string> = new Set(),
  maxNew = Infinity,
  budget?: LessonBudget,
  /** Nouveaux mots visés par cette leçon (leçons à objectif : 4 en leçon Mots, 0 en leçon Verbe). */
  perLesson?: number,
): SessionState {
  const skip = new Set(parts.resume)
  const dueAll = parts.due.filter((id) => !skip.has(id))
  const hot = (parts.hot ?? []).filter((id) => !skip.has(id) && !dueAll.slice(0, LESSON_REVIEWS).includes(id)).slice(0, LESSON_HOT)
  // Tout premier jour : rien à revoir, on découvre un peu plus de mots.
  const firstDay = dueAll.length + hot.length + parts.practice.filter((id) => !skip.has(id)).length === 0
  const evening = new Date(now).getHours() >= EVENING_HOUR
  // Plafond du jour (core/daily.ts) : les mots commencés et pas validés passent toujours.
  const nNew = Math.min(firstDay ? 5 : (perLesson ?? (evening ? LESSON_NEW_EVENING : LESSON_NEW)), Math.max(0, maxNew))
  const pending = [...parts.resume, ...parts.fresh.filter((id) => !parts.resume.includes(id))].slice(0, Math.max(nNew, parts.resume.length))
  let due: string[]
  let extra: string[]
  if (budget) {
    // Leçon calibrée en temps : les blocs hors mots et les nouveaux mots d'abord, puis les révisions
    // (les mots de la veille en tête), puis des mots déjà appris jusqu'à la durée visée.
    const { costs } = budget
    const old = dueAll.length + hot.length + parts.practice.length > 0
    let left = budget.seconds - budget.fixed - pending.length * costs.newWord - hot.length * costs.review - (old ? costs.phraseExtra : 0)
    // Peu de temps et des révisions en attente : un nouveau mot de moins (les révisions d'abord).
    while (pending.length > Math.max(1, parts.resume.length) && dueAll.length >= LESSON_MIN_REVIEWS && left < LESSON_MIN_REVIEWS * costs.review) {
      pending.pop()
      left += costs.newWord
    }
    const fits = () => left >= costs.review / 2
    const wakeIds = dueAll.filter((id) => (parts.wake ?? []).includes(id))
    due = [...wakeIds]
    left -= wakeIds.length * costs.review
    for (const id of dueAll) {
      if (due.length >= LESSON_MAX_OLD || (due.length > 0 && !fits())) break
      if (due.includes(id) || hot.includes(id)) continue
      due.push(id)
      left -= costs.review
    }
    extra = []
    for (const id of parts.practice) {
      if (due.length + hot.length + extra.length >= LESSON_MAX_OLD || !fits()) break
      if (due.includes(id) || skip.has(id) || hot.includes(id) || extra.includes(id)) continue
      extra.push(id)
      left -= costs.review
    }
  } else {
    due = dueAll.slice(0, LESSON_REVIEWS)
    extra = parts.practice
      .filter((id) => !due.includes(id) && !skip.has(id) && !hot.includes(id))
      .slice(0, Math.max(0, LESSON_MIN_OLD - due.length - hot.length))
  }
  const wakeSet = new Set((parts.wake ?? []).filter((id) => due.includes(id)))
  const triage = nNew > 0 ? (parts.triage ?? []).filter((id) => !skip.has(id)).slice(0, TRIAGE_SIZE) : []
  const wake = due.filter((id) => wakeSet.has(id)).map((id) => ({ ...sitem(id, false, hard.has(id)), wake: true }))
  const rest = shuffleOld(
    [
      ...due.filter((id) => !wakeSet.has(id)).map((id) => sitem(id, false, hard.has(id))),
      ...hot.map((id) => ({ ...sitem(id, false), practice: true, hot: true })),
      ...extra.map((id) => ({ ...sitem(id, false, hard.has(id)), practice: true })),
    ],
    now,
  )
  const items = [...wake, ...rest]
  return {
    mode: 'review',
    lesson: true,
    createdAt: now,
    items,
    pending,
    target: pending.length,
    step: 0,
    maxActive: 2,
    lastMatchStep: 0,
    ...(triage.length ? { triage } : {}),
  }
}

/**
 * Tri « Je connais déjà » fait : chaque mot coché devient un rappel de mémoire à réussir
 * (« Dis-le »), et les nouveaux mots de la leçon sont pris parmi ceux qui restent.
 * `known` vide : tri passé, la leçon garde ses nouveaux mots.
 */
export function applyTriage(s: SessionState, known: string[]): SessionState {
  const list = s.triage ?? []
  const k = new Set(known.filter((id) => list.includes(id)))
  if (!k.size) return { ...s, triage: undefined }
  const resume = s.pending.filter((id) => !list.includes(id))
  const fresh = s.pending.filter((id) => list.includes(id)).length
  const replaced = list.filter((id) => !k.has(id) && !resume.includes(id)).slice(0, fresh)
  const checks = list.filter((id) => k.has(id)).map((id) => ({ ...sitem(id, true), introduced: true, needed: 1, known: true }))
  const pending = [...resume, ...replaced]
  return { ...s, triage: undefined, items: [...checks, ...s.items], pending, target: pending.length + checks.length }
}

/** Mélange déterministe (révisions et entraînement entremêlés). */
function shuffleOld(items: SItem[], seed: number): SItem[] {
  let x = seed % 2147483647 || 1
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) {
    x = (x * 48271) % 2147483647
    const j = x % (i + 1)
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

export function createLearnSession(newIds: string[], target: number, now = Date.now()): SessionState {
  return {
    mode: 'learn',
    createdAt: now,
    items: [],
    pending: [...newIds],
    target,
    step: 0,
    maxActive: 3,
    lastMatchStep: 0,
  }
}

/** Ajoute des nouveaux mots à apprendre (mode « sans limite »). */
export function addPending(s: SessionState, ids: string[]): SessionState {
  const known = new Set([...s.pending, ...s.items.map((i) => i.id)])
  return { ...s, pending: [...s.pending, ...ids.filter((id) => !known.has(id))] }
}

export function introducedCount(s: SessionState): number {
  return s.items.filter((i) => i.isNew && i.introduced).length
}

function activeNew(s: SessionState): number {
  return s.items.filter((i) => i.isNew && i.introduced && !i.done).length
}

function canIntroduce(s: SessionState): boolean {
  return s.pending.length > 0 && introducedCount(s) < s.target
}

/** Calcule la prochaine étape sans modifier l'état. */
export function peekStep(s: SessionState): Step {
  if (s.triage?.length) return { kind: 'triage', ids: s.triage }
  const open = s.items.filter((i) => !i.done)
  // Mots repris d'une session interrompue : on remontre la fiche.
  const notIntro = open.find((i) => !i.introduced)
  if (notIntro) return { kind: 'intro', id: notIntro.id }

  // Un mot qui vient d'être présenté est vérifié par un petit exercice, après un autre mot : la
  // réponse n'est plus sous les yeux, il faut aller la chercher (une vérification immédiate se
  // réussit à tous les coups et n'apprend presque rien).
  const fresh = open.find((i) => i.isNew && i.correct + i.errors === 0)
  if (fresh && fresh.cooldown <= 0) return fresh.remind ? { kind: 'reminder', id: fresh.id } : { kind: 'exercise', id: fresh.id }

  // Leçon Verbe : réciter les verbes de la veille, puis apprendre celui du jour, avant tout le reste.
  const verbFirst = (s.extras ?? []).findIndex((e) => !e.done && (e.kind === 'learn' || e.kind === 'recite') && s.step >= e.at)
  if (verbFirst >= 0) return { kind: 'extra', index: verbFirst }

  // Rappel au réveil : les mots appris la veille passent avant tout le reste.
  const wake = open.find((i) => i.wake && i.correct + i.errors === 0)
  if (wake) return { kind: 'exercise', id: wake.id }

  // Verbes de la leçon : à leur tour, entre deux mots.
  const extra = (s.extras ?? []).findIndex((e) => !e.done && s.step >= e.at)
  if (extra >= 0) return { kind: 'extra', index: extra }

  const ready = open.filter((i) => i.cooldown <= 0)

  // Paires à associer : de la reconnaissance facile, utile surtout comme échauffement. En début de
  // leçon, sur des mots à retravailler (jamais sur un mot à réviser : ce serait lui souffler la
  // réponse avant son vrai rappel), puis de temps en temps sur des mots déjà travaillés ici.
  const warm = s.items.filter((i) => i.practice && !i.hot && i.correct + i.errors === 0)
  const started = s.items.some((i) => i.isNew || (!i.wake && i.correct + i.errors > 0))
  if (s.lastMatchStep === 0 && !started && warm.length >= 4) return { kind: 'match', ids: warm.slice(0, 4).map((i) => i.id) }

  // Introduire un nouveau mot quand il y a de la place, ou que rien n'est prêt.
  // Jamais deux fiches d'affilée : le mot qui vient d'être présenté passe d'abord son exercice.
  if (!fresh && canIntroduce(s) && (activeNew(s) < s.maxActive || ready.length === 0)) {
    return { kind: 'intro', id: s.pending[0] }
  }

  // Paires à associer de temps en temps, sur des mots déjà travaillés dans la leçon.
  const seen = s.items.filter((i) => (i.isNew ? i.introduced : i.correct + i.errors > 0))
  if (seen.length >= 4 && s.step - s.lastMatchStep >= MATCH_EVERY && ready.length > 0) {
    const ids = [...seen].sort((a, b) => a.correct - a.errors - (b.correct - b.errors)).slice(0, 4).map((i) => i.id)
    return { kind: 'match', ids }
  }

  // Rien de prêt : un autre mot plutôt que celui dont la fiche vient d'être vue.
  const others = open.filter((i) => i !== fresh)
  const pool = ready.length ? ready : others.length ? others : open
  if (!pool.length) {
    // Les mots sont finis : les verbes pas encore faits passent avant la fin.
    const left = (s.extras ?? []).findIndex((e) => !e.done)
    return left >= 0 ? { kind: 'extra', index: left } : { kind: 'done' }
  }
  // Priorité : ceux qui posent le plus de problèmes, puis ceux qui attendent depuis le plus longtemps.
  const sorted = [...pool].sort((a, b) => {
    const pa = a.errors * 2 - a.correct + a.cooldown
    const pb = b.errors * 2 - b.correct + b.cooldown
    return pb - pa || a.cooldown - b.cooldown
  })
  const target = sorted[0]
  if (target.remind) return { kind: 'reminder', id: target.id }
  return { kind: 'exercise', id: target.id }
}

function tick(s: SessionState): SessionState {
  return { ...s, step: s.step + 1, items: s.items.map((i) => ({ ...i, cooldown: Math.max(0, i.cooldown - 1) })) }
}

function update(s: SessionState, id: string, fn: (i: SItem) => SItem): SessionState {
  return { ...s, items: s.items.map((i) => (i.id === id ? fn(i) : i)) }
}

/** Le mot vient d'être présenté (fiche découverte). */
export function markIntroduced(s: SessionState, id: string): SessionState {
  let next = tick(s)
  if (next.items.some((i) => i.id === id)) {
    next = update(next, id, (i) => ({ ...i, introduced: true, cooldown: INTRO_GAP }))
  } else {
    next = { ...next, pending: next.pending.filter((p) => p !== id), items: [...next.items, { ...sitem(id, true), introduced: true, cooldown: INTRO_GAP }] }
  }
  return next
}

export function markReminded(s: SessionState, id: string): SessionState {
  return update(s, id, (i) => ({ ...i, remind: false }))
}

/** Un exercice de verbe de la leçon est fini (sa réponse est enregistrée à part, dans les cartes de verbes). */
export function markExtraDone(s: SessionState, index: number): SessionState {
  const next = tick(s)
  return { ...next, extras: (next.extras ?? []).map((e, i) => (i === index ? { ...e, done: true } : e)) }
}

/** Ajoute les verbes à une leçon, répartis entre les mots (le premier après quelques mots). */
export function withExtras(
  s: SessionState,
  verbs: { item: DrillItem; isNew: boolean }[],
  flash: FlashQ[] | null,
  ear: EarQ[] | null = null,
  block: {
    listen?: { qs: ListenQ[]; title: string; storyId: string }
    sprint?: SprintQ[]
    learn?: { pair: VerbPair; rule?: string }
    recite?: VerbPair[]
  } = {},
): SessionState {
  const extras: LessonExtra[] = []
  if (block.recite?.length) extras.push({ kind: 'recite', pairs: block.recite, at: 0, done: false })
  if (block.learn) extras.push({ kind: 'learn', ...block.learn, at: 0, done: false })
  const span = Math.max(6, s.items.length + s.pending.length * 3)
  verbs.forEach((v, k) => extras.push({ kind: 'verb', item: v.item, isNew: v.isNew, at: 2 + Math.round(((k + 0.5) * span) / (verbs.length + 1)), done: false }))
  if (flash?.length) extras.push({ kind: 'flash', qs: flash, at: Math.round(span * 0.6) + 1, done: false })
  // Leçon Écoute (histoire + oreille) : l'oreille d'abord, l'histoire ensuite.
  if (ear?.length) extras.push({ kind: 'ear', qs: ear, at: Math.round(span * (block.listen?.qs.length ? 0.25 : 0.6)) + 1, done: false })
  if (block.listen?.qs.length) extras.push({ kind: 'listen', ...block.listen, at: Math.round(span * 0.6) + 1, done: false })
  if (block.sprint?.length) extras.push({ kind: 'sprint', qs: block.sprint, at: Math.round(span * 0.6) + 1, done: false })
  extras.sort((a, b) => a.at - b.at)
  // Questions sur le verbe appris : après l'apprentissage, espacées par d'autres exercices.
  const head = extras.filter((e) => e.kind === 'learn' || e.kind === 'recite').length
  for (let k = head; k < extras.length; k++) {
    const prev = k > 0 ? extras[k - 1].at : -3
    if (extras[k].at - prev < 3) extras[k] = { ...extras[k], at: prev + 3 }
  }
  return extras.length ? { ...s, extras } : s
}

export function markMatchDone(s: SessionState): SessionState {
  return { ...tick(s), lastMatchStep: s.step + 1 }
}

export interface AnswerEffect {
  state: SessionState
  /** Le mot vient d'être validé pour cette session : il faut l'enregistrer dans FSRS. */
  finished?: SItem
}

/**
 * `hints` : indices utilisés à l'exercice Écrire. Un indice : le mot est retrouvé mais pas su
 * (il revient une fois de plus dans la séance, ne compte pas comme rappel, note « Difficile » au mieux).
 * Deux indices ou plus : il compte comme raté (voir core/hint.ts).
 */
export function answer(s: SessionState, id: string, correct: boolean, ms: number, exType?: string, hints = 0): AnswerEffect {
  // « Je connais déjà » confirmé seulement par un vrai rappel, sans aide.
  if (correct && (hints >= 2 || (hints === 1 && s.items.find((i) => i.id === id)?.known))) correct = false
  const helped = correct && hints === 1
  let next = tick(s)
  let finished: SItem | undefined
  next = update(next, id, (i) => {
    const first = i.firstCorrect === undefined
    const u: SItem = {
      ...i,
      lastEx: exType ?? i.lastEx,
      firstCorrect: first ? correct : i.firstCorrect,
      firstMs: first ? ms : i.firstMs,
      firstType: first ? exType : i.firstType,
    }
    if (helped) {
      // Trouvé avec une lettre : compte pour la progression, mais il faudra le retrouver encore une fois seul.
      u.correct += 1
      u.hinted = true
      u.cooldown = COOLDOWN_OK
      // Garde-fou : à force de réussites avec aide, le mot finit quand même par sortir de la séance.
      if (u.correct >= MAX_NEW_CORRECT + 1) u.needed = Math.max(0, u.needed - 1)
    } else if (correct) {
      u.correct += 1
      u.needed = Math.max(0, u.needed - 1)
      u.cooldown = COOLDOWN_OK + Math.min(u.correct, 3)
    } else {
      u.errors += 1
      // Un mot raté revient vite et doit être réussi plusieurs fois.
      u.needed = Math.min(u.needed + 1, u.isNew ? NEW_REPS + 1 : u.hard ? HARD_REPS + 1 : 2)
      u.cooldown = COOLDOWN_KO
      u.remind = u.errors >= 2
    }
    // « Je connais déjà » raté : c'est un mot nouveau comme les autres (fiche, puis exercices).
    if (!correct && i.known) {
      return { ...sitem(id, true), introduced: false }
    }
    if (correct && !helped && exType && RECALL_TYPES.has(exType)) u.recalled = true
    // Nouveau mot reconnu mais jamais retrouvé de mémoire : encore un exercice, où il faut le dire ou l'écrire.
    if (u.needed === 0 && u.isNew && !u.known && !u.recalled && exType && u.correct < MAX_NEW_CORRECT) u.needed = 1
    if (u.needed === 0) {
      u.done = true
      finished = u
    }
    return u
  })
  return { state: next, finished }
}

/**
 * Exercice qui ne compte pas pour la mémoire (prononciation au micro) : la séance avance,
 * le mot attend un peu, mais ni réussite ni erreur ne sont comptées.
 */
export function skipStep(s: SessionState, id: string, exType?: string): SessionState {
  return update(tick(s), id, (i) => ({ ...i, lastEx: exType ?? i.lastEx, cooldown: COOLDOWN_OK }))
}

export function isFinished(s: SessionState): boolean {
  return peekStep(s).kind === 'done'
}

export function progress(s: SessionState): { done: number; total: number } {
  const totalItems = s.items.length + Math.max(0, Math.min(s.target - introducedCount(s), s.pending.length))
  const units = (i: SItem) => (i.known ? 1 : i.isNew ? NEW_REPS : i.hard ? HARD_REPS : REVIEW_REPS)
  const total = s.items.reduce((n, i) => n + Math.max(units(i) + i.errors, i.correct + i.needed), 0) + Math.max(0, totalItems - s.items.length) * NEW_REPS
  const done = s.items.reduce((n, i) => n + i.correct, 0)
  return { done: Math.min(done, total), total: Math.max(total, 1) }
}
