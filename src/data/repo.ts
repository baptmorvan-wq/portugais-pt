// Accès aux données d'apprentissage : toute la logique de persistance est ici.
import { twinItems } from '../core/twins'
import { db, type DayStat } from './db'
import type { Catalog } from './catalog'
import type { Item, Kind, Level } from '../core/types'
import {
  applyGrade,
  applyKnown,
  gradeFromOutcome,
  memoryLearnedAt,
  tomorrowMorning,
  newCardRecord,
  retrievability,
  reviewPriority,
  type CardRecord,
  type Grade,
} from '../core/srs'
import { measureSeconds } from '../core/lessonTime'
import { LESSON_HOT, TRIAGE_SIZE, type SessionState, type SItem } from '../core/session'
import { BACKLOG, dailyGoal, type DailyGoal } from '../core/daily'
import { analyse, fragileMaxGap, isFragile, type Difficulty } from '../core/difficult'
import type { NotifPrefs } from '../core/notifications'
import { LESSON_SIZE, pickPractice, type PracticeCandidate } from '../core/practice'
import type { Rng } from '../core/rng'
import { computeAnalytics, type Analytics } from '../core/analytics'
import { levelReport, type LevelData, type LevelReport, type TestResult } from '../core/level'
import { verbData } from '../core/verbs'
import { bilanMonday, bilanOffered, computeWeekly, weekKey, type Weekly } from '../core/weekly'
import { consolidation, newWordsAfterConsolidation, type Consolidation } from '../core/consolidate'
import { isTransparent, isTransparentId } from '../core/transparent'
import { effectiveDue, HOT_HOURS, isHot, memoryDay, memoryState, type LoggedAttempt, type MemoryState } from '../core/memory'

export function dayKey(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

async function bumpDay(now: Date, patch: Partial<Omit<DayStat, 'day'>>) {
  const day = dayKey(now)
  await db.transaction('rw', db.days, async () => {
    const cur: DayStat = (await db.days.get(day)) ?? { day, learned: 0, reviewed: 0, correct: 0, wrong: 0 }
    const next: DayStat = {
      ...cur,
      learned: cur.learned + (patch.learned ?? 0),
      reviewed: cur.reviewed + (patch.reviewed ?? 0),
      correct: cur.correct + (patch.correct ?? 0),
      wrong: cur.wrong + (patch.wrong ?? 0),
    }
    if (patch.practiced) next.practiced = (cur.practiced ?? 0) + patch.practiced
    if (patch.lessons) next.lessons = (cur.lessons ?? 0) + patch.lessons
    if (patch.known) next.known = (cur.known ?? 0) + patch.known
    await db.days.put(next)
  })
}

export async function getCards(): Promise<Map<string, CardRecord>> {
  const all = await db.cards.toArray()
  return new Map(all.map((c) => [c.id, c]))
}

/** Le mot a été présenté sur une fiche découverte. */
export async function recordIntro(id: string, now = new Date()): Promise<void> {
  const existing = await db.cards.get(id)
  if (!existing) await db.cards.put(newCardRecord(id, now))
}

/** Enregistre chaque réponse immédiatement (on peut quitter à tout moment). */
export async function recordAnswer(
  itemId: string,
  exercise: string,
  correct: boolean,
  ms: number,
  given?: string,
  now = new Date(),
  practice = false,
): Promise<AnswerUndo> {
  return db.transaction('rw', db.cards, db.logs, db.days, async () => {
    const logId = (await db.logs.add({ itemId, at: now, exercise, correct, ms, given, ...(practice ? { practice: true } : {}) })) as number
    const prev = await db.cards.get(itemId)
    const rec = prev ?? newCardRecord(itemId, now)
    await db.cards.put({
      ...rec,
      correct: rec.correct + (correct ? 1 : 0),
      wrong: rec.wrong + (correct ? 0 : 1),
      lastCorrect: correct,
      lastSeen: now,
    })
    await bumpDay(now, correct ? { correct: 1 } : { wrong: 1 })
    return { logId, itemId, at: now, correct, prev }
  })
}

/** De quoi effacer une réponse qui vient d'être enregistrée (erreur de manip, micro qui a mal compris). */
export interface AnswerUndo {
  logId: number
  itemId: string
  at: Date
  correct: boolean
  /** Le mot tel qu'il était avant cette réponse (absent : il n'existait pas encore). */
  prev?: CardRecord
}

/** Efface une réponse : elle ne compte plus nulle part (mots difficiles, niveaux, statistiques, jour). */
export async function undoAnswer(u: AnswerUndo): Promise<void> {
  await db.transaction('rw', [db.cards, db.logs, db.days, db.reviews], async () => {
    await db.logs.delete(u.logId)
    // Si la réponse avait déjà changé le planning, la note FSRS disparaît aussi.
    await db.reviews.where('itemId').equals(u.itemId).filter((r) => new Date(r.at).getTime() >= new Date(u.at).getTime()).delete()
    if (u.prev) await db.cards.put(u.prev)
    else await db.cards.delete(u.itemId)
    await bumpDay(u.at, u.correct ? { correct: -1 } : { wrong: -1 })
  })
}

/** Le mot est validé pour la session : mise à jour de son planning FSRS. */
export async function recordFinished(si: SItem, now = new Date()): Promise<CardRecord> {
  return db.transaction('rw', [db.cards, db.days, db.logs, db.reviews], async () => {
    const rec = (await db.cards.get(si.id)) ?? newCardRecord(si.id, now)
    const wasLearned = !!rec.learnedAt
    // Déjà connu, confirmé par un rappel réussi : pas d'apprentissage, première révision dans 3 jours.
    if (si.known && !wasLearned) {
      const next = applyKnown(rec, now)
      await db.cards.put(next)
      await bumpDay(now, { learned: 1, known: 1 })
      return next
    }
    const grade = gradeFromOutcome(!wasLearned, {
      firstCorrect: si.firstCorrect ?? true,
      errors: si.errors,
      ms: si.firstMs ?? 5000,
      recall: ['fr2pt', 'type', 'order', 'say', 'image', 'phrase'].includes(si.firstType ?? ''),
      hinted: si.hinted,
    })
    let next = applyGrade(rec, grade, now)
    await db.reviews.add({ itemId: si.id, at: now, rating: grade, state: rec.fsrs.state })
    // Mot difficile : il revient dès le lendemain, quel que soit l'intervalle FSRS,
    // jusqu'à ce qu'il sorte de la liste des mots difficiles.
    const diff = wasLearned ? await difficultyOf(si.id) : undefined
    if (diff?.hard) {
      const cap = tomorrowMorning(now)
      if (new Date(next.fsrs.due).getTime() > cap.getTime()) next = { ...next, fsrs: { ...next.fsrs, due: cap } }
    } else if (wasLearned && isFragile(diff, next.fsrs.lapses, now)) {
      // Mot qui s'oublie souvent : pas de grand saut, l'écart au plus double (voir core/difficult.ts).
      const prev = rec.fsrs.last_review ? new Date(rec.fsrs.last_review) : rec.lastSeen ? new Date(rec.lastSeen) : now
      const cap = tomorrowMorning(now)
      cap.setDate(cap.getDate() + fragileMaxGap((now.getTime() - prev.getTime()) / 86400000) - 1)
      if (new Date(next.fsrs.due).getTime() > cap.getTime()) next = { ...next, fsrs: { ...next.fsrs, due: cap } }
    }
    await db.cards.put(next)
    await bumpDay(now, wasLearned ? { reviewed: 1 } : { learned: 1 })
    return next
  })
}

/**
 * Mot validé pendant une leçon d'entraînement libre : le planning FSRS ne bouge pas
 * (les révisions prévues restent la référence), on compte seulement le mot du jour.
 */
export async function recordPracticed(now = new Date()): Promise<void> {
  await bumpDay(now, { practiced: 1 })
}

/** Une leçon d'entraînement vient d'être terminée. */
export async function recordLesson(now = new Date()): Promise<void> {
  await bumpDay(now, { lessons: 1 })
}

/** Mots d'une leçon d'entraînement libre : déjà appris, pas à réviser aujourd'hui. */
export function practiceIds(p: Progress, catalog: Catalog, n = LESSON_SIZE, now = new Date(), rng: Rng = Math.random, fillTo = n): string[] {
  const hard = new Set(hardIds(p.diff, p.cards, catalog))
  const due = new Set(dueIds(p.cards, catalog, now, hard, p.memory))
  const daysAgo = (d: Date) => {
    const a = new Date(d)
    a.setHours(12, 0, 0, 0)
    const b = new Date(now)
    b.setHours(12, 0, 0, 0)
    return Math.round((b.getTime() - a.getTime()) / 86400000)
  }
  const candidates: PracticeCandidate[] = [...p.cards.values()]
    .filter((c) => c.learnedAt && !c.easy && catalog.byId.has(c.id) && !due.has(c.id))
    .map((c) => ({
      id: c.id,
      hard: hard.has(c.id),
      errRatio: c.wrong / Math.max(1, c.correct + c.wrong),
      lastCorrect: c.lastCorrect,
      retrievability: retrievability(c, now),
      daysSinceSeen: c.lastSeen ? daysAgo(new Date(c.lastSeen)) : undefined,
      memory: p.memory.get(c.id),
    }))
  return pickPractice(candidates, n, rng, fillTo)
}

/** Marque (ou démarque) un mot comme « trop facile » : il ne revient plus dans les séances. */
export async function setEasy(id: string, easy: boolean, now = new Date()): Promise<void> {
  await db.transaction('rw', db.cards, async () => {
    const rec = (await db.cards.get(id)) ?? newCardRecord(id, now)
    await db.cards.put({ ...rec, easy: easy || undefined })
  })
}

// ---------- Mots difficiles ----------

async function difficultyOf(id: string): Promise<Difficulty> {
  const logs = await db.logs.where('itemId').equals(id).toArray()
  return analyse(logs)
}

async function attemptsByItem(): Promise<Map<string, LoggedAttempt[]>> {
  const byItem = new Map<string, LoggedAttempt[]>()
  // Lecture d'un seul bloc : sur iPhone, parcourir le journal entrée par entrée (curseur) coûte un
  // aller-retour par réponse enregistrée, soit plusieurs secondes à l'ouverture après quelques semaines.
  for (const l of await db.logs.toArray()) {
    const list = byItem.get(l.itemId)
    if (list) list.push(l)
    else byItem.set(l.itemId, [l])
  }
  return byItem
}

function difficultiesFrom(byItem: Map<string, LoggedAttempt[]>): Map<string, Difficulty> {
  const out = new Map<string, Difficulty>()
  for (const [id, list] of byItem) out.set(id, analyse(list))
  return out
}

/** État « difficile » de chaque mot ayant au moins une réponse. */
export async function getDifficulties(): Promise<Map<string, Difficulty>> {
  return difficultiesFrom(await attemptsByItem())
}

/** Tout l'état d'apprentissage : planning FSRS, mots difficiles et niveau de mémoire prouvé. */
export interface Progress {
  cards: Map<string, CardRecord>
  diff: Map<string, Difficulty>
  memory: Map<string, MemoryState>
  /** Journal des réponses, par mot. */
  attempts?: Map<string, LoggedAttempt[]>
}

export async function getProgress(): Promise<Progress> {
  const [cards, byItem] = await Promise.all([getCards(), attemptsByItem()])
  const diff = difficultiesFrom(byItem)
  const memory = new Map<string, MemoryState>()
  for (const c of cards.values()) {
    const m = memoryState(memoryLearnedAt(c), byItem.get(c.id) ?? [], !!diff.get(c.id)?.hard)
    // Mot transparent (et pas « déjà connu ») : consolidation plus rapide.
    memory.set(c.id, isTransparentId(c.id) && !c.known ? { ...m, fast: true } : m)
  }
  return { cards, diff, memory, attempts: byItem }
}

/** Mots récents à consolider avant d'en apprendre de nouveaux (voir core/consolidate.ts). */
export function consolidationOf(p: Progress, catalog: Catalog, now = new Date()): Consolidation {
  return consolidation(p.cards.values(), p.memory, p.attempts ?? new Map(), now, (id) => catalog.byId.has(id))
}

/** Les nouveaux mots attendent : des mots récents ne sont pas encore revus, ou trop sont fragiles. */
export function holdsNewWords(c: Consolidation): boolean {
  return newWordsAfterConsolidation(c, 1) === 0
}

/** Mots difficiles du catalogue, les moins bien réussis d'abord. */
export function hardIds(diff: Map<string, Difficulty>, cards: Map<string, CardRecord>, catalog: Catalog): string[] {
  return [...diff.entries()]
    .filter(([id, d]) => d.hard && catalog.byId.has(id) && !!cards.get(id)?.learnedAt && !cards.get(id)?.easy)
    .sort((a, b) => a[1].rate - b[1].rate || b[1].since!.getTime() - a[1].since!.getTime())
    .map(([id]) => id)
}

/** Un mot difficile revient chaque jour : il est à revoir s'il n'a pas encore été vu aujourd'hui. */
function hardDue(c: CardRecord, now: Date): boolean {
  return !c.lastSeen || dayKey(new Date(c.lastSeen)) !== dayKey(now)
}

/**
 * Mots à réviser, les plus problématiques d'abord. Les mots difficiles reviennent chaque jour.
 * `memory` : un mot pas encore « long terme » revient au plus tard après 1, 3 puis 7 jours,
 * même si FSRS prévoit plus loin (voir core/memory.ts).
 */
export function dueIds(
  cards: Map<string, CardRecord>,
  catalog: Catalog,
  now = new Date(),
  hard: Set<string> = new Set(),
  memory: Map<string, MemoryState> = new Map(),
): string[] {
  // Une révision prévue aujourd'hui, à n'importe quelle heure, compte dès le matin : toutes les
  // révisions du jour arrivent d'un coup au lieu de tomber au compte-gouttes dans la journée.
  const endOfDay = new Date(now)
  endOfDay.setHours(24, 0, 0, 0)
  // Un mot vu il y a moins de 6 h attend : le revoir maintenant serait une révision à chaud.
  const recent = (c: CardRecord) => !!c.lastSeen && now.getTime() - new Date(c.lastSeen).getTime() < HOT_HOURS * 3600000
  const due = (c: CardRecord) => !!c.learnedAt && !recent(c) && effectiveDue(c.fsrs.due, memory.get(c.id)).getTime() < endOfDay.getTime()
  return [...cards.values()]
    .filter((c) => catalog.byId.has(c.id) && !c.easy && (due(c) || (hard.has(c.id) && !!c.learnedAt && hardDue(c, now))))
    .sort((a, b) => reviewPriority(b, now) + (hard.has(b.id) ? 5 : 0) - reviewPriority(a, now) - (hard.has(a.id) ? 5 : 0))
    .map((c) => c.id)
}

/**
 * Mots appris dans les dernières heures (pas encore de nuit depuis) : la leçon suivante les
 * reprend « à chaud ». Ceux revus il y a le plus longtemps d'abord, pour espacer un peu.
 */
export function hotIds(cards: Map<string, CardRecord>, catalog: Catalog, now = new Date()): string[] {
  return [...cards.values()]
    .filter((c) => c.learnedAt && !c.easy && !c.known && catalog.byId.has(c.id) && isHot(new Date(c.learnedAt), now))
    .sort((a, b) => new Date(a.lastSeen ?? a.learnedAt!).getTime() - new Date(b.lastSeen ?? b.learnedAt!).getTime())
    .map((c) => c.id)
}

/** Mots découverts lors d'une session interrompue, jamais validés. */
export function unfinishedIds(cards: Map<string, CardRecord>, catalog: Catalog): string[] {
  return [...cards.values()].filter((c) => !c.learnedAt && !c.easy && catalog.byId.has(c.id)).map((c) => c.id)
}

export interface NewWordFilter {
  theme?: string
  level?: Level
  kind?: Kind
}

/** Prochains mots à apprendre, par priorité (fréquence), en respectant les prérequis. */
export function nextNewIds(cards: Map<string, CardRecord>, catalog: Catalog, n: number, filter: NewWordFilter = {}, exclude: Set<string> = new Set()): string[] {
  const eligible: Item[] = []
  const planned = new Set<string>()
  const known = (id: string) => cards.has(id) || planned.has(id) || exclude.has(id)
  // On prend un peu plus de candidats que nécessaire pour pouvoir mélanger les thèmes.
  const want = filter.theme ? n : n + LOOKAHEAD
  for (const it of catalog.items) {
    if (eligible.length >= want) break
    if (known(it.id)) continue
    if (filter.theme && !it.themes.includes(filter.theme)) continue
    if (filter.level && it.level !== filter.level) continue
    if (filter.kind && it.kind !== filter.kind) continue
    if ((it.requires ?? []).some((r) => catalog.byId.has(r) && !known(r))) continue
    eligible.push(it)
    planned.add(it.id)
  }
  if (filter.theme) return eligible.slice(0, n).map((i) => i.id)
  // Mots appris ces derniers jours, encore fragiles : leurs jumeaux de forme attendent un peu.
  const since = Date.now() - TWIN_DAYS * 86_400_000
  const fragile = [...cards.values()].filter((c) => +(c.learnedAt ?? 0) >= since).map((c) => catalog.byId.get(c.id)).filter((it): it is Item => !!it)
  return interleaveThemes(eligible, n, (id) => cards.has(id) || exclude.has(id) || !catalog.byId.has(id), fragile).map((i) => i.id)
}

/**
 * Catégories grammaticales ou personnelles : elles ne regroupent pas des mots de sens voisin,
 * donc pas besoin de les séparer.
 */
export const NON_SEMANTIC_THEMES = new Set(['ma liste', 'verbes essentiels', 'adjectifs', 'mots outils', 'faux amis'])
const semanticThemes = (it: Item) => it.themes.filter((t) => !NON_SEMANTIC_THEMES.has(t))

/** Un mot appris depuis moins de ce nombre de jours est encore fragile : pas de jumeau de forme. */
const TWIN_DAYS = 3

/** Nombre de mots qu'on accepte de « sauter » pour éviter deux mots du même thème d'affilée. */
const LOOKAHEAD = 6

/**
 * Évite d'apprendre d'affilée des mots du même thème (ex. trois fruits) : ils se confondent
 * entre eux (interférence sémantique, Nakata & Suzuki 2019). On garde l'ordre de fréquence,
 * en ne regardant que quelques mots plus loin.
 */
export function interleaveThemes(candidates: Item[], n: number, alreadyKnown: (id: string) => boolean = () => false, fragile: Item[] = []): Item[] {
  const rest = [...candidates]
  const out: Item[] = []
  const taken = new Set<string>()
  const ready = (it: Item) => (it.requires ?? []).every((r) => taken.has(r) || alreadyKnown(r))
  while (out.length < n && rest.length) {
    const recent = out.slice(-2)
    const clash = (it: Item) => recent.some((r) => semanticThemes(r).some((t) => semanticThemes(it).includes(t)))
    const window = rest.slice(0, LOOKAHEAD + 1)
    // Jumeaux de forme (pão / pau) : jamais dans le même lot, ni juste après l'autre (voir core/twins.ts).
    const twin = (it: Item) => [...fragile, ...out].some((o) => twinItems(o, it))
    const pickIdx = rest.indexOf(
      window.find((it) => ready(it) && !twin(it) && !clash(it)) ?? window.find((it) => ready(it) && !twin(it)) ?? window.find(ready) ?? rest[0],
    )
    const [it] = rest.splice(pickIdx, 1)
    out.push(it)
    taken.add(it.id)
  }
  return out
}

export const NEW_PER_DAY_CHOICES = [5, 10, 15, 20]
/** Au-delà de ce nombre de révisions à faire, plus de nouveaux mots : on rattrape d'abord (règle d'Anki). */
export const BACKLOG_STOP = BACKLOG

/** Nouveaux mots encore permis aujourd'hui (0 si trop de révisions attendent). */
export function newWordsAllowed(learnedToday: number, due: number, newPerDay: number): number {
  if (due > BACKLOG_STOP) return 0
  return Math.max(0, newPerDay - learnedToday)
}

/** Nouveaux mots encore permis aujourd'hui, d'après la base (voir core/daily.ts). */
export async function newWordsLeft(catalog: Catalog, now = new Date()): Promise<number> {
  return (await getStats(catalog, now)).goal.newLeft
}

/** Premier jour où la série compte les leçons terminées (et non plus une simple réponse). */
export const LESSON_STREAK_FROM = '2026-12-06'

/** Les mots d'une leçon : à réviser, à retravailler, commencés, nouveaux. */
export async function lessonParts(catalog: Catalog, now = new Date()) {
  const p = await getProgress()
  const hard = new Set(hardIds(p.diff, p.cards, catalog))
  const cons = consolidationOf(p, catalog, now)
  // Consolider d'abord : les mots récents pas encore revus depuis la nuit passent en tête des révisions.
  const dueAll = dueIds(p.cards, catalog, now, hard, p.memory)
  const due = [...cons.waiting, ...dueAll.filter((id) => !cons.waiting.includes(id))]
  // Mots récents ratés aujourd'hui : repris à chaud en premier, avant les mots appris dans les dernières heures.
  const shaky = cons.shaky.filter((id) => !due.includes(id))
  const hot = [...shaky, ...hotIds(p.cards, catalog, now).filter((id) => !shaky.includes(id))].slice(0, LESSON_HOT)
  // Assez de mots déjà appris pour remplir une leçon calibrée en temps (core/lessonTime.ts).
  const practice = practiceIds(p, catalog, LESSON_SIZE * 3, now, Math.random, LESSON_SIZE).filter((id) => !hot.includes(id))
  const resume = unfinishedIds(p.cards, catalog)
  const settings = await getSettings()
  const days = await dayCounts(now)
  const remaining = catalog.items.length - [...p.cards.values()].filter((c) => catalog.byId.has(c.id)).length
  const goal = dailyGoal(days.today, days.yesterday, dueAll.length, remaining, settings.newPerDay, holdsNewWords(cons))
  // Nouveaux mots de cette leçon : moins s'il reste quelques mots fragiles.
  const maxNew = newWordsAfterConsolidation(cons, goal.newLeft)
  const fresh = maxNew > 0 ? nextNewIds(p.cards, catalog, Math.min(5, maxNew), {}, new Set(resume)) : []
  // Les prochains mots, assez pour le tri « Je connais déjà » et pour remplacer ceux qu'on connaît.
  // Les mots transparents (difícil / difficile) n'y sont jamais : on les apprend comme les autres.
  const triage =
    maxNew > 0
      ? nextNewIds(p.cards, catalog, TRIAGE_SIZE * 2, {}, new Set(resume))
          .filter((id) => {
            const it = catalog.byId.get(id)
            return !!it && !isTransparent(it)
          })
          .slice(0, TRIAGE_SIZE)
      : []
  // Mots appris la veille : leur première révision est le rappel au réveil.
  const wake = due.filter((id) => {
    const c = p.cards.get(id)
    return !!c?.learnedAt && !c.known && memoryDay(new Date(c.learnedAt)) === memoryDay(now) - 1
  })
  return { parts: { due, practice, resume, fresh, hot, wake, triage }, hard, goal, maxNew, consolidation: cons }
}

async function dayCounts(now: Date): Promise<{ today?: DayStat; yesterday?: DayStat }> {
  const y = new Date(now)
  y.setDate(y.getDate() - 1)
  const [today, yesterday] = await Promise.all([db.days.get(dayKey(now)), db.days.get(dayKey(y))])
  return { today, yesterday }
}

export interface Stats {
  learned: number
  mastered: number
  learning: number
  due: number
  remaining: number
  streak: number
  /** Leçons terminées aujourd'hui (la série est gardée dès la première). */
  lessonsToday: number
  today: DayStat
  recent: DayStat[]
  /** Mots appris cumulés sur les 30 derniers jours (courbe). */
  growth: { day: string; total: number }[]
  byMastery: Record<string, number>
  /** Mots difficiles (beaucoup d'erreurs récentes), les moins réussis d'abord. */
  hard: string[]
  /** Objectif du jour (révisions, nouveaux mots, réussite). */
  goal: DailyGoal
  /** Nouveaux mots encore permis aujourd'hui. */
  newLeft: number
}

export async function getStats(catalog: Catalog, now = new Date()): Promise<Stats> {
  const progress = await getProgress()
  const { cards, diff, memory } = progress
  const days = await db.days.toArray()
  const hard = hardIds(diff, cards, catalog)
  const dayMap = new Map(days.map((d) => [d.day, d]))
  const valid = [...cards.values()].filter((c) => catalog.byId.has(c.id))
  const learnedCards = valid.filter((c) => c.learnedAt)
  const byMastery: Record<string, number> = { court: 0, long: 0, maitrise: 0 }
  for (const c of learnedCards) {
    const level = memory.get(c.id)?.level ?? 'court'
    byMastery[level] = (byMastery[level] ?? 0) + 1
  }

  const empty = (day: string): DayStat => ({ day, learned: 0, reviewed: 0, correct: 0, wrong: 0 })
  const recent: DayStat[] = []
  for (let i = 13; i >= 0; i--) {
    const d = new Date(now)
    d.setDate(d.getDate() - i)
    const k = dayKey(d)
    recent.push(dayMap.get(k) ?? empty(k))
  }

  let streak = 0
  // La série tient avec au moins une leçon terminée par jour (avant ce changement : une réponse suffisait).
  const active = (k: string) => {
    const d = dayMap.get(k)
    if (!d) return false
    return k >= LESSON_STREAK_FROM ? (d.lessons ?? 0) > 0 : d.correct + d.wrong > 0
  }
  const cursor = new Date(now)
  if (!active(dayKey(cursor))) cursor.setDate(cursor.getDate() - 1)
  while (active(dayKey(cursor))) {
    streak++
    cursor.setDate(cursor.getDate() - 1)
  }

  const growth: { day: string; total: number }[] = []
  const learnedDates = learnedCards.map((c) => dayKey(new Date(c.learnedAt!))).sort()
  for (let i = 29; i >= 0; i--) {
    const d = new Date(now)
    d.setDate(d.getDate() - i)
    const k = dayKey(d)
    growth.push({ day: k, total: learnedDates.filter((x) => x <= k).length })
  }

  const due = dueIds(cards, catalog, now, new Set(hard), memory).length
  const remaining = catalog.items.length - valid.length
  const yest = new Date(now)
  yest.setDate(yest.getDate() - 1)
  const goal = dailyGoal(dayMap.get(dayKey(now)), dayMap.get(dayKey(yest)), due, remaining, (await getSettings()).newPerDay, holdsNewWords(consolidationOf(progress, catalog, now)))
  return {
    learned: learnedCards.length,
    mastered: byMastery.maitrise,
    learning: learnedCards.length - byMastery.maitrise,
    due,
    remaining,
    goal,
    newLeft: goal.newLeft,
    streak,
    lessonsToday: dayMap.get(dayKey(now))?.lessons ?? 0,
    today: dayMap.get(dayKey(now)) ?? empty(dayKey(now)),
    recent,
    growth,
    byMastery,
    hard,
  }
}

// ---------- Session en cours (reprise après fermeture) ----------

export async function saveSession(s: SessionState | null): Promise<void> {
  if (!s) await db.meta.delete('session')
  else await db.meta.put({ key: 'session', value: { ...s, target: Number.isFinite(s.target) ? s.target : -1 } })
}

export async function loadSession(): Promise<SessionState | null> {
  const row = await db.meta.get('session')
  if (!row) return null
  const s = row.value as SessionState
  if (s.target === -1) s.target = Infinity
  // Une session de révision d'un autre jour est périmée : les mots à revoir ont changé.
  // (Les mots nouveaux non terminés sont repris automatiquement par unfinishedIds.)
  if (s.mode === 'review' && dayKey(new Date(s.createdAt)) !== dayKey(new Date())) return null
  if (Date.now() - new Date(s.createdAt).getTime() > 3 * 86400000) return null
  return s
}

// ---------- Paramètres ----------

export interface Settings {
  sound: boolean
  haptics: boolean
  /** Tic haptique expérimental sur iPhone (interrupteur système). */
  iosHaptic: boolean
  animations: boolean
  speechExercises: boolean
  typingExercises: boolean
  autoAdvance: boolean
  /** Migration : « Continuer » manuel par défaut depuis le 3/12/2026 (retour de Baptiste). */
  manualContinue?: boolean
  slowRate: number
  voiceURI?: string
  /** Son de bonne réponse choisi dans Réglages › Sons (voir SUCCESS_SOUNDS). */
  successSound: string
  /** Petit son « paire trouvée » (exercice Associer). */
  pairSound: string
  /** Migration : sons choisis par Baptiste le 8/12/2026 appliqués une fois aux anciennes installations. */
  soundPick?: string
  /** Nombre maximum de nouveaux mots par jour (comme Anki : la charge de révisions suit ce rythme). */
  newPerDay: number
  /** Mode jour (clair), nuit (sombre) ou automatique comme l'iPhone. Absent : on garde celui du téléphone. */
  theme?: 'auto' | 'light' | 'dark'
  /** Notifications de l'app iPhone (rappels, mots difficiles, dernière chance). Absent : réglages par défaut. */
  notif?: NotifPrefs
}

export const DEFAULT_SETTINGS: Settings = {
  sound: true,
  haptics: true,
  iosHaptic: true,
  animations: true,
  speechExercises: true,
  typingExercises: true,
  // Baptiste préfère appuyer lui-même sur « Continuer » pour avoir le temps de lire.
  autoAdvance: false,
  manualContinue: true,
  slowRate: 0.7,
  successSound: 'soft',
  pairSound: 'zen-drop',
  soundPick: '2026-12-08',
  newPerDay: 10,
}

export async function getSettings(): Promise<Settings> {
  const row = await db.settings.get('settings')
  const saved = { ...((row?.value as Partial<Settings>) ?? {}) }
  // Anciennes installations : l'avance automatique était activée par défaut ; on la coupe une fois.
  if (row && !saved.manualContinue) {
    saved.autoAdvance = false
    saved.manualContinue = true
  }
  // Nouveaux sons choisis par Baptiste (8/12/2026) : on les applique une fois, ensuite son choix dans Réglages reste.
  if (row && saved.soundPick !== '2026-12-08') {
    saved.successSound = DEFAULT_SETTINGS.successSound
    saved.pairSound = DEFAULT_SETTINGS.pairSound
    saved.soundPick = '2026-12-08'
  }
  return { ...DEFAULT_SETTINGS, ...saved }
}

export async function saveSettings(s: Settings): Promise<void> {
  await db.settings.put({ key: 'settings', value: s })
}

// ---------- Conversations ----------

export async function recordDialogue(id: string, score: number, now = new Date()): Promise<void> {
  const cur = await db.dialogues.get(id)
  await db.dialogues.put({ id, completedAt: now, score, best: Math.max(score, cur?.best ?? 0) })
  // Une conversation compte pour la série du jour.
  await bumpDay(now, { correct: 1 })
}

export async function getDialogueResults() {
  const rows = await db.dialogues.toArray()
  return new Map(rows.map((r) => [r.id, r]))
}

// ---------- Mots personnels ----------

export async function getCustomItems(): Promise<Item[]> {
  return db.custom.toArray()
}

// ---------- Section Verbes ----------

/** Enregistre une forme travaillée dans la section Verbes (cartes « vb: » / « vp: », hors catalogue). */
function localDay(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** Temps médian des bonnes réponses de verbes : 7 derniers jours, et la même semaine il y a deux semaines. */
export async function verbSpeed(now = new Date()): Promise<{ now: number | null; before: number | null }> {
  const day = 864e5
  const logs = await db.logs.where('at').above(new Date(now.getTime() - 21 * day)).toArray()
  const med = (xs: number[]) => {
    if (xs.length < 5) return null
    const s = [...xs].sort((a, b) => a - b)
    return s[Math.floor(s.length / 2)]
  }
  const ms = (from: number, to: number) =>
    logs
      .filter((l) => l.exercise === 'verbe-oral' && l.correct && l.ms > 0 && l.ms < 30000)
      .filter((l) => {
        const t = new Date(l.at).getTime()
        return t >= now.getTime() - from * day && t < now.getTime() - to * day
      })
      .map((l) => l.ms)
  return { now: med(ms(7, 0)), before: med(ms(21, 14)) }
}

export async function recordVerbCard(
  id: string,
  grade: Grade,
  ok: boolean,
  now = new Date(),
  log?: { mode: string; tense: string; given?: string; ms?: number; fast?: boolean },
): Promise<CardRecord> {
  return db.transaction('rw', [db.cards, db.logs, db.days, db.reviews], async () => {
    const rec = (await db.cards.get(id)) ?? newCardRecord(id, now)
    await db.reviews.add({ itemId: id, at: now, rating: grade, state: rec.fsrs.state })
    // Maîtrise : jours différents où la forme a été réussie, et vitesse de la dernière bonne réponse.
    const day = localDay(now)
    const okDays = ok ? [...(rec.okDays ?? []).filter((d) => d !== day), day].slice(-5) : (rec.okDays ?? [])
    const fast = ok ? !!log?.fast : false
    const next = applyGrade({ ...rec, correct: rec.correct + (ok ? 1 : 0), wrong: rec.wrong + (ok ? 0 : 1), lastCorrect: ok, lastSeen: now, okDays, fast }, grade, now)
    await db.cards.put(next)
    // Journal : sert aux statistiques (réussite par temps verbal) et compte pour la série du jour.
    if (log) {
      await db.logs.add({ itemId: id, at: now, exercise: `verbe-${log.mode}`, correct: ok, ms: log.ms ?? 0, given: log.given, tense: log.tense })
      await bumpDay(now, ok ? { correct: 1 } : { wrong: 1 })
    }
    return next
  })
}

// ---------- Statistiques détaillées (écran Progrès) ----------

export async function getAnalytics(catalog: Catalog, now = new Date()): Promise<Analytics> {
  const [{ cards, diff }, logs] = await Promise.all([getProgress(), db.logs.toArray()])
  const hard = new Set(hardIds(diff, cards, catalog))
  return computeAnalytics(logs, cards, catalog.byId, catalog.items.length, hard, now)
}

/**
 * Semaine en cours (lundi → dimanche) pour l'écran « Série prolongée » :
 * vrai pour chaque jour où la série a tenu (au moins une leçon terminée).
 */
export async function streakWeek(now = new Date()): Promise<boolean[]> {
  const days = await db.days.toArray()
  const dayMap = new Map(days.map((d) => [d.day, d]))
  const monday = new Date(now)
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7))
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(monday)
    d.setDate(monday.getDate() + i)
    const k = dayKey(d)
    const s = dayMap.get(k)
    if (!s) return false
    return k >= LESSON_STREAK_FROM ? (s.lessons ?? 0) > 0 : s.correct + s.wrong > 0
  })
}

// ---------- Astuces mnémotechniques de Sardi (mots difficiles) ----------
export interface Mnemo {
  /** Astuce affichée (la dernière). */
  text: string
  /** Astuces déjà proposées pour ce mot, pour ne pas les reproposer. */
  seen: string[]
}

export async function getMnemo(id: string): Promise<Mnemo | null> {
  const row = await db.meta.get(`mnemo:${id}`)
  return (row?.value as Mnemo | undefined) ?? null
}

export async function saveMnemo(id: string, text: string): Promise<Mnemo> {
  const prev = await getMnemo(id)
  const m: Mnemo = { text, seen: [...(prev?.seen ?? []), text].slice(-6) }
  await db.meta.put({ key: `mnemo:${id}`, value: m })
  return m
}

// ---------- Bilan de la semaine ----------

/** Bilan d'une semaine (`back` = 0 : la plus récente, voir core/weekly.ts). */
export async function getWeekly(catalog: Catalog, back = 0, now = new Date()): Promise<Weekly> {
  const [{ cards, diff }, logs, days, settings] = await Promise.all([getProgress(), db.logs.toArray(), db.days.toArray(), getSettings()])
  const dayMap = new Map(days.map((d) => [d.day, d]))
  return computeWeekly({
    logs,
    cards,
    byId: catalog.byId,
    hard: new Set(hardIds(diff, cards, catalog)),
    activeDay: (k) => {
      const d = dayMap.get(k)
      if (!d) return false
      return k >= LESSON_STREAK_FROM ? (d.lessons ?? 0) > 0 : d.correct + d.wrong > 0
    },
    monday: bilanMonday(now, back),
    newPerDay: settings.newPerDay,
  })
}

const WEEKLY_SEEN = 'weekly:seen'

/** Le bilan de la semaine attend sur l'accueil : du dimanche au mercredi, pas encore ouvert, semaine travaillée. */
export async function weeklyWaiting(now = new Date()): Promise<boolean> {
  if (!bilanOffered(now)) return false
  const monday = bilanMonday(now)
  const seen = (await db.meta.get(WEEKLY_SEEN))?.value
  if (seen === weekKey(monday)) return false
  const end = new Date(monday)
  end.setDate(end.getDate() + 7)
  return (await db.logs.where('at').between(monday, end).limit(1).count()) > 0
}

export async function markWeeklySeen(now = new Date()): Promise<void> {
  await db.meta.put({ key: WEEKLY_SEEN, value: weekKey(bilanMonday(now)) })
}

/** Durée de chaque type d'exercice, mesurée sur les 400 dernières réponses (core/lessonTime.ts). */
export async function exerciseSeconds(): Promise<Record<string, number>> {
  const logs = await db.logs.orderBy('at').reverse().limit(400).toArray()
  return measureSeconds(logs)
}

// ---------- Repère « Mon niveau » (core/level.ts) ----------

let levelData: Promise<LevelData> | null = null
function loadLevelData(): Promise<LevelData> {
  if (!levelData) {
    levelData = fetch(import.meta.env.BASE_URL + 'data/niveau.json').then((r) => {
      if (!r.ok) throw new Error(String(r.status))
      return r.json() as Promise<LevelData>
    })
    levelData.catch(() => (levelData = null))
  }
  return levelData
}

export { loadLevelData }

export async function getLevelTest(): Promise<TestResult | null> {
  return ((await db.meta.get('niveau:test'))?.value as TestResult | undefined) ?? null
}

export async function saveLevelTest(t: TestResult): Promise<void> {
  await db.meta.put({ key: 'niveau:test', value: t })
}

export async function getLevelReport(catalog: Catalog): Promise<LevelReport> {
  const [data, progress, test] = await Promise.all([loadLevelData(), getProgress(), getLevelTest()])
  return levelReport({
    data,
    cards: progress.cards,
    memory: progress.memory,
    valid: (id) => {
      const it = catalog.byId.get(id)
      return !!it && it.kind !== 'forme'
    },
    verbs: verbData() ?? null,
    test,
  })
}
