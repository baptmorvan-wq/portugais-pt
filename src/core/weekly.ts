// Bilan de la semaine : ce qui est resté, ce qui résiste, et un conseil de Sardi.
// Tout est recalculé depuis le journal des réponses et les cartes (comme l'écran Progrès) :
// rien à stocker, et les semaines passées se relisent à l'identique.
//
// Définitions (mêmes horloges que core/memory.ts et core/analytics.ts) :
// - Semaine : du lundi 0 h au dimanche 24 h (heure locale).
// - Mot retenu : retrouvé du premier coup « à froid » cette semaine (première réponse d'un jour
//   de mémoire, plus de 6 h après le passage précédent, après le jour où il a été appris),
//   et sans rappel à froid raté dans la semaine.
// - Mot qui résiste : au moins 2 erreurs cette semaine et plus d'erreurs que de bonnes réponses,
//   ou mot difficile raté au moins une fois cette semaine.

import { dayNumber, HOT_HOURS, memoryDay } from './memory'
import type { CardRecord } from './srs'
import type { Item } from './types'

export interface WeekLog {
  itemId: string
  at: Date
  exercise: string
  correct: boolean
}

export interface WeekDay {
  day: string
  /** Leçon terminée (ou, avant la règle des leçons, au moins une réponse). */
  active: boolean
}

export interface RetainedWord {
  id: string
  pt: string
  fr: string
  /** Jours sans voir le mot avant de le retrouver (le plus long de la semaine). */
  gap: number
}

export interface ResistingWord {
  id: string
  pt: string
  fr: string
  wrong: number
  n: number
}

export interface Advice {
  key: 'regularite' | 'resistent' | 'oubli' | 'ecoute' | 'production' | 'rythme' | 'bravo' | 'debut'
  text: string
  /** Bouton proposé avec le conseil. */
  action?: 'hard' | 'lesson' | 'settings'
}

export interface Weekly {
  /** Lundi de la semaine (AAAA-MM-JJ). */
  start: string
  /** Dimanche de la semaine (AAAA-MM-JJ). */
  end: string
  days: WeekDay[]
  activeDays: number
  newWords: number
  answers: number
  /** Réussite de la semaine (0 à 1), null sans réponse. */
  success: number | null
  /** Réussite de la semaine d'avant, pour comparer. */
  prevSuccess: number | null
  prevNewWords: number
  /** Rappels à froid de la semaine (réussis / total). */
  recalls: { ok: number; n: number }
  retained: RetainedWord[]
  resisting: ResistingWord[]
  advice: Advice
}

export function weekKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** Lundi 0 h de la semaine de `d`. */
export function mondayOf(d: Date): Date {
  const m = new Date(d.getFullYear(), d.getMonth(), d.getDate())
  m.setDate(m.getDate() - ((m.getDay() + 6) % 7))
  return m
}

function addDays(d: Date, n: number): Date {
  const x = new Date(d)
  x.setDate(x.getDate() + n)
  return x
}

/**
 * Semaine présentée par le bilan : le dimanche, la semaine qui se termine ;
 * les autres jours, la dernière semaine complète. `back` remonte d'autant de semaines.
 */
export function bilanMonday(now: Date, back = 0): Date {
  const thisMonday = mondayOf(now)
  const base = now.getDay() === 0 ? thisMonday : addDays(thisMonday, -7)
  return addDays(base, -7 * back)
}

/** Le bilan est proposé sur l'accueil du dimanche au mercredi, tant qu'il n'a pas été ouvert. */
export function bilanOffered(now: Date): boolean {
  return [0, 1, 2, 3].includes(now.getDay())
}

export interface WeeklyInput {
  logs: WeekLog[]
  cards: Map<string, CardRecord>
  byId: Map<string, Item>
  hard: Set<string>
  /** Jours actifs (leçon terminée) par clé AAAA-MM-JJ. */
  activeDay: (key: string) => boolean
  monday: Date
  newPerDay?: number
}

export function computeWeekly(inp: WeeklyInput): Weekly {
  const { cards, byId, hard, monday } = inp
  const from = monday.getTime()
  const to = addDays(monday, 7).getTime()
  const prevFrom = addDays(monday, -7).getTime()
  const sorted = inp.logs
    .filter((l) => byId.has(l.itemId))
    .map((l) => ({ ...l, t: new Date(l.at).getTime() }))
    .sort((a, b) => a.t - b.t)
  const week = sorted.filter((l) => l.t >= from && l.t < to)
  const prevWeek = sorted.filter((l) => l.t >= prevFrom && l.t < from)

  const days: WeekDay[] = Array.from({ length: 7 }, (_, i) => {
    const k = weekKey(addDays(monday, i))
    return { day: k, active: inp.activeDay(k) }
  })
  const rate = (rows: { correct: boolean }[]) => (rows.length ? rows.filter((r) => r.correct).length / rows.length : null)

  const learnedIn = (a: number, b: number) =>
    [...cards.values()].filter((c) => c.learnedAt && byId.has(c.id) && new Date(c.learnedAt).getTime() >= a && new Date(c.learnedAt).getTime() < b).length

  // ---------- Rappels à froid de la semaine ----------
  const byItem = new Map<string, typeof sorted>()
  for (const l of sorted) {
    const list = byItem.get(l.itemId)
    if (list) list.push(l)
    else byItem.set(l.itemId, [l])
  }
  const retained: RetainedWord[] = []
  let recallOk = 0
  let recallN = 0
  for (const [id, list] of byItem) {
    const learnedAt = cards.get(id)?.learnedAt
    if (!learnedAt) continue
    const learnDay = memoryDay(new Date(learnedAt))
    const seen = new Set<number>()
    let prevAt = new Date(learnedAt).getTime()
    let ok = 0
    let missed = false
    let gap = 0
    for (const l of list) {
      const k = memoryDay(new Date(l.t))
      const hot = l.t - prevAt < HOT_HOURS * 3600000
      const before = prevAt
      prevAt = Math.max(prevAt, l.t)
      if (k <= learnDay || seen.has(k)) continue
      seen.add(k)
      if (hot || l.t < from || l.t >= to) continue
      recallN++
      if (l.correct) {
        recallOk++
        ok++
        gap = Math.max(gap, dayNumber(new Date(l.t)) - dayNumber(new Date(before)))
      } else missed = true
    }
    const it = byId.get(id)!
    if (ok > 0 && !missed && !hard.has(id)) retained.push({ id, pt: it.pt, fr: it.fr, gap })
  }
  retained.sort((a, b) => b.gap - a.gap || a.pt.localeCompare(b.pt))

  // ---------- Mots qui résistent ----------
  const resisting: ResistingWord[] = []
  const weekByItem = new Map<string, { wrong: number; n: number }>()
  for (const l of week) {
    const s = weekByItem.get(l.itemId) ?? { wrong: 0, n: 0 }
    s.n++
    if (!l.correct) s.wrong++
    weekByItem.set(l.itemId, s)
  }
  for (const [id, s] of weekByItem) {
    const resists = (s.wrong >= 2 && s.wrong * 2 >= s.n) || (hard.has(id) && s.wrong >= 1)
    if (!resists) continue
    const it = byId.get(id)!
    resisting.push({ id, pt: it.pt, fr: it.fr, wrong: s.wrong, n: s.n })
  }
  resisting.sort((a, b) => b.wrong - a.wrong || b.wrong / b.n - a.wrong / a.n)

  const activeDays = days.filter((d) => d.active).length
  const w: Omit<Weekly, 'advice'> = {
    start: weekKey(monday),
    end: weekKey(addDays(monday, 6)),
    days,
    activeDays,
    newWords: learnedIn(from, to),
    answers: week.length,
    success: rate(week),
    prevSuccess: rate(prevWeek),
    prevNewWords: learnedIn(prevFrom, from),
    recalls: { ok: recallOk, n: recallN },
    retained,
    resisting,
  }
  return { ...w, advice: adviceFor(w, week, inp.newPerDay ?? 10) }
}

const LISTEN = new Set(['listen'])
const PRODUCE = new Set(['fr2pt', 'type', 'say', 'image', 'order'])

/** Un seul conseil, le plus utile d'abord. Court : une phrase, deux au plus. */
export function adviceFor(w: Omit<Weekly, 'advice'>, week: { exercise: string; correct: boolean }[], newPerDay: number): Advice {
  if (w.answers === 0)
    return { key: 'debut', text: 'Semaine calme. Une leçon par jour suffit pour repartir : je m’occupe du reste.', action: 'lesson' }
  if (w.activeDays <= 3)
    return {
      key: 'regularite',
      text: `${w.activeDays} jour${w.activeDays > 1 ? 's' : ''} sur 7. Un peu chaque jour retient mieux qu’une longue séance : vise une leçon par jour.`,
      action: 'lesson',
    }
  // Quelques mots qui résistent expliquent souvent les oublis : on commence par eux.
  const recall = w.recalls.n >= 8 ? w.recalls.ok / w.recalls.n : null
  if (w.resisting.length >= 3)
    return { key: 'resistent', text: `${w.resisting.length} mots résistent. Retravaille-les et demande-moi une astuce pour chacun.`, action: 'hard' }
  if (recall !== null && recall < 0.75)
    return { key: 'oubli', text: 'Tu oublies un peu vite. Moins de nouveaux mots la semaine prochaine, et tes révisions d’abord.', action: 'settings' }
  const r = (set: Set<string>) => {
    const rows = week.filter((l) => set.has(l.exercise))
    return rows.length >= 8 ? rows.filter((l) => l.correct).length / rows.length : null
  }
  const listen = r(LISTEN)
  if (listen !== null && listen < 0.7)
    return { key: 'ecoute', text: 'L’écoute te résiste. Réécoute en mode lent avant de répondre : l’oreille s’habitue vite.' }
  const produce = r(PRODUCE)
  if (produce !== null && produce < 0.7)
    return { key: 'production', text: 'Retrouver le mot toi-même reste dur. C’est normal : c’est cet effort qui l’ancre.' }
  if (recall !== null && recall >= 0.85 && w.activeDays >= 6 && newPerDay < 20)
    return { key: 'rythme', text: 'Tu retiens très bien. Tu peux passer à plus de nouveaux mots par jour.', action: 'settings' }
  if (w.resisting.length > 0) return { key: 'resistent', text: 'Belle semaine. Encore un effort sur les mots qui résistent.', action: 'hard' }
  return { key: 'bravo', text: 'Belle semaine ! Garde ce rythme, la régularité fait tout.' }
}

/** Libellé court d'une semaine : « 7 – 13 déc. ». */
const MONTHS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.']
export function weekLabel(start: string, end: string): string {
  const [, m1, d1] = start.split('-').map(Number)
  const [, m2, d2] = end.split('-').map(Number)
  return m1 === m2 ? `${d1} – ${d2} ${MONTHS[m2 - 1]}` : `${d1} ${MONTHS[m1 - 1]} – ${d2} ${MONTHS[m2 - 1]}`
}
