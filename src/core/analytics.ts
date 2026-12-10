// Statistiques de progression (écran « Progrès ») : tout est recalculé depuis le journal
// des réponses et les cartes, comme Anki ou AlgoApp. Rien à migrer, rien à stocker en plus.
//
// Quelques définitions :
// - Rétention réelle : part des « rappels à froid » réussis, c'est-à-dire la première réponse
//   de la journée pour un mot déjà appris un jour précédent (même règle que core/memory.ts).
//   C'est le chiffre qui dit si les mots restent, pas seulement si on réussit les exercices.
// - Mémoire estimée : probabilité moyenne, selon FSRS, de retrouver chaque mot appris aujourd'hui.
// - Erreurs : toutes les réponses (y compris pendant l'apprentissage), regroupées par exercice,
//   nature du mot, thème, temps verbal et mot.

import { isTransparentId } from './transparent'
import { dayNumber, effectiveDue, HOT_HOURS, memoryDay, memoryState, type LoggedAttempt, type MemoryState } from './memory'
import { memoryLearnedAt, retrievability, type CardRecord, type Mastery } from './srs'
import type { Item, Kind } from './types'
import { shortTense } from './verbs'

export interface LogRow {
  itemId: string
  at: Date
  exercise: string
  correct: boolean
  ms: number
  given?: string
  /** Temps verbal travaillé (section Verbes). */
  tense?: string
}

export interface Rate {
  key: string
  label: string
  n: number
  ok: number
  rate: number
}

export interface WordErrors {
  id: string
  pt: string
  fr: string
  n: number
  wrong: number
  rate: number
  hard: boolean
}

export interface Confusion {
  id: string
  /** Bonne réponse attendue. */
  expected: string
  /** Réponse donnée à la place. */
  given: string
  count: number
  /** La bonne réponse est en français (exercice « Reconnaître »). */
  fr: boolean
}

export interface DayPoint {
  day: string
  n: number
  ok: number
}

export interface Analytics {
  learned: number
  levels: Record<Mastery, number> & { aDecouvrir: number; enCours: number }
  totalAnswers: number
  totalCorrect: number
  /** Temps passé à répondre (ms), approximatif (somme des temps de réponse). */
  studyMs: number
  activeDays: number
  bestStreak: number
  /** Rétention réelle sur 30 jours, et sur les 30 jours d'avant (comparaison). */
  retention: { rate: number; n: number; prevRate: number; prevN: number }
  /** Probabilité moyenne de se souvenir aujourd'hui (FSRS), mots appris seulement. */
  recallToday: number
  /** Mots qu'on risque d'oublier (probabilité < 80 %). */
  atRisk: number
  /** Activité des 18 dernières semaines (réponses par jour), du lundi au dimanche. */
  heatmap: DayPoint[]
  /** Réussite jour par jour sur 30 jours. */
  daily: DayPoint[]
  /** Vocabulaire cumulé (appris, et « long terme ou mieux ») sur 60 jours. */
  growth: { day: string; learned: number; solid: number }[]
  /** Révisions prévues les 14 prochains jours (index 0 = aujourd'hui, retards compris). */
  forecast: { day: string; n: number }[]
  byExercise: Rate[]
  byKind: Rate[]
  byTheme: Rate[]
  byTense: Rate[]
  byHour: Rate[]
  /** Temps de réponse médian des bonnes réponses, par semaine (8 dernières). */
  speed: { week: string; ms: number; n: number }[]
  worstWords: WordErrors[]
  confusions: Confusion[]
  insights: string[]
}

export const EXERCISE_LABEL: Record<string, string> = {
  pt2fr: 'Reconnaître',
  fr2pt: 'Retrouver le mot',
  listen: 'Écoute',
  cloze: 'Dans une phrase',
  conj: 'Conjugaison',
  order: 'Construire la phrase',
  speak: 'À l’oral',
  say: 'De mémoire',
  type: 'Écrire',
  image: 'Nomme l’image',
  trap: 'Piège pour francophone',
  match: 'Associer',
  'verbe-oral': 'Verbes à l’oral',
  'verbe-ecrit': 'Verbes à l’écrit',
}

export const KIND_LABEL: Record<Kind, string> = {
  verbe: 'Verbes',
  expression: 'Expressions',
  nom: 'Noms',
  adjectif: 'Adjectifs',
  mot: 'Petits mots',
  forme: 'Formes conjuguées',
}

const HOURS: [string, string, number, number][] = [
  ['matin', 'Matin (5 h – 12 h)', 5, 12],
  ['aprem', 'Après-midi (12 h – 18 h)', 12, 18],
  ['soir', 'Soir (18 h – 23 h)', 18, 23],
  ['nuit', 'Nuit (23 h – 5 h)', 23, 29],
]

export function dayKeyOf(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function addDays(d: Date, n: number): Date {
  const x = new Date(d)
  x.setDate(x.getDate() + n)
  return x
}

/** Nom de temps verbal lisible et commun aux deux sources (catalogue et section Verbes). */
export function tenseKey(t: string): string {
  const s = shortTense(t)
  if (s.startsWith('passé simple')) return 'passé'
  return s
}

function rateOf(key: string, label: string, rows: { correct: boolean }[]): Rate {
  const ok = rows.filter((r) => r.correct).length
  return { key, label, n: rows.length, ok, rate: rows.length ? ok / rows.length : 0 }
}

function group<T>(rows: T[], key: (r: T) => string | undefined): Map<string, T[]> {
  const m = new Map<string, T[]>()
  for (const r of rows) {
    const k = key(r)
    if (k === undefined) continue
    const l = m.get(k)
    if (l) l.push(r)
    else m.set(k, [r])
  }
  return m
}

function median(xs: number[]): number {
  if (!xs.length) return 0
  const s = [...xs].sort((a, b) => a - b)
  const mid = s.length >> 1
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2
}

/** Depuis ce jour, l'écoute demande le sens du mot entendu (et non plus le mot portugais). */
const LISTEN_MEANING_FROM = new Date(2026, 11, 10, 18)

/** Réponse attendue selon le type d'exercice (pour afficher les confusions). */
function expectedFor(it: Item, exercise: string, at?: Date): { text: string; fr: boolean } | undefined {
  if (exercise === 'pt2fr') return { text: it.fr, fr: true }
  // Écoute : on choisit le sens depuis le 10/12 (avant, on choisissait le mot portugais entendu).
  if (exercise === 'listen') return at && new Date(at) >= LISTEN_MEANING_FROM ? { text: it.fr, fr: true } : { text: it.pt, fr: false }
  if (['fr2pt', 'conj', 'type'].includes(exercise)) return { text: it.pt, fr: false }
  if (exercise === 'cloze') return { text: it.cloze ?? it.pt, fr: false }
  return undefined
}

const pct = (x: number) => `${Math.round(x * 100)} %`

export function computeAnalytics(
  logs: LogRow[],
  cards: Map<string, CardRecord>,
  byId: Map<string, Item>,
  totalItems: number,
  hard: Set<string> = new Set(),
  now = new Date(),
): Analytics {
  const sorted = [...logs].sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime())
  const today = dayNumber(now)
  const wordLogs = sorted.filter((l) => byId.has(l.itemId))

  // ---------- Mots appris et niveaux de mémoire ----------
  const byItem = group(wordLogs, (l) => l.itemId)
  const valid = [...cards.values()].filter((c) => byId.has(c.id))
  const learnedCards = valid.filter((c) => c.learnedAt)
  const memory = new Map<string, MemoryState>()
  const levels = { nouveau: 0, court: 0, long: 0, maitrise: 0, aDecouvrir: Math.max(0, totalItems - valid.length), enCours: valid.length - learnedCards.length }
  for (const c of learnedCards) {
    const base = memoryState(memoryLearnedAt(c), (byItem.get(c.id) ?? []) as LoggedAttempt[], hard.has(c.id))
    const m = isTransparentId(c.id) && !c.known ? { ...base, fast: true } : base
    memory.set(c.id, m)
    levels[m.level]++
  }

  // ---------- Mémoire estimée (FSRS) ----------
  let rSum = 0
  let atRisk = 0
  for (const c of learnedCards) {
    if (c.easy) {
      rSum += 1
      continue
    }
    const r = retrievability(c, now)
    rSum += r
    if (r < 0.8) atRisk++
  }
  const recallToday = learnedCards.length ? rSum / learnedCards.length : 0

  // ---------- Rétention réelle (rappels à froid) ----------
  const coldRecalls: { at: Date; correct: boolean }[] = []
  for (const [id, list] of byItem) {
    const learnedAt = cards.get(id)?.learnedAt
    if (!learnedAt) continue
    // Même horloge que les niveaux : jour qui commence à 4 h, et rien de moins de 6 h après le passage précédent.
    const learnDay = memoryDay(new Date(learnedAt))
    const seen = new Set<number>()
    let prevAt = new Date(learnedAt).getTime()
    for (const l of [...list].sort((x, y) => new Date(x.at).getTime() - new Date(y.at).getTime())) {
      const t = new Date(l.at).getTime()
      const k = memoryDay(new Date(l.at))
      const hot = t - prevAt < HOT_HOURS * 3600000
      prevAt = Math.max(prevAt, t)
      if (k <= learnDay || seen.has(k)) continue
      seen.add(k)
      if (!hot) coldRecalls.push(l)
    }
  }
  const inWindow = (at: Date, from: number, to: number) => {
    const age = today - dayNumber(new Date(at))
    return age >= from && age < to
  }
  const cur = coldRecalls.filter((r) => inWindow(r.at, 0, 30))
  const prev = coldRecalls.filter((r) => inWindow(r.at, 30, 60))
  const retention = {
    rate: cur.length ? cur.filter((r) => r.correct).length / cur.length : 0,
    n: cur.length,
    prevRate: prev.length ? prev.filter((r) => r.correct).length / prev.length : 0,
    prevN: prev.length,
  }

  // ---------- Activité ----------
  const byDay = group(sorted, (l) => dayKeyOf(new Date(l.at)))
  const point = (k: string): DayPoint => {
    const l = byDay.get(k) ?? []
    return { day: k, n: l.length, ok: l.filter((x) => x.correct).length }
  }
  // 18 semaines complètes, la dernière contenant aujourd'hui (colonnes du lundi au dimanche).
  const monday = addDays(now, -((now.getDay() + 6) % 7))
  const start = addDays(monday, -17 * 7)
  const heatmap: DayPoint[] = []
  for (let d = start; dayNumber(d) <= dayNumber(addDays(monday, 6)); d = addDays(d, 1)) heatmap.push(point(dayKeyOf(d)))
  const daily: DayPoint[] = []
  for (let i = 29; i >= 0; i--) daily.push(point(dayKeyOf(addDays(now, -i))))

  const activeNums = [...byDay.keys()].map((k) => {
    const [y, m, d] = k.split('-').map(Number)
    return dayNumber(new Date(y, m - 1, d))
  })
  activeNums.sort((a, b) => a - b)
  let bestStreak = 0
  let run = 0
  for (let i = 0; i < activeNums.length; i++) {
    run = i > 0 && activeNums[i] === activeNums[i - 1] + 1 ? run + 1 : 1
    bestStreak = Math.max(bestStreak, run)
  }

  // ---------- Courbe du vocabulaire (60 jours) ----------
  const growth: Analytics['growth'] = []
  const learnedDays = learnedCards.map((c) => dayNumber(new Date(c.learnedAt!)))
  for (let i = 59; i >= 0; i -= 1) {
    const d = addDays(now, -i)
    const k = dayNumber(d)
    const end = new Date(d)
    end.setHours(23, 59, 59, 999)
    let solid = 0
    for (const c of learnedCards) {
      if (dayNumber(new Date(c.learnedAt!)) > k) continue
      const m = i === 0 ? memory.get(c.id) : memoryState(memoryLearnedAt(c), ((byItem.get(c.id) ?? []) as LoggedAttempt[]).filter((a) => new Date(a.at) <= end), false)
      if (m && (m.level === 'long' || m.level === 'maitrise')) solid++
    }
    growth.push({ day: dayKeyOf(d), learned: learnedDays.filter((x) => x <= k).length, solid })
  }

  // ---------- Prévisions ----------
  const forecast = Array.from({ length: 14 }, (_, i) => ({ day: dayKeyOf(addDays(now, i)), n: 0 }))
  for (const c of learnedCards) {
    if (c.easy) continue
    const due = hard.has(c.id) ? now : effectiveDue(new Date(c.fsrs.due), memory.get(c.id))
    const idx = Math.max(0, dayNumber(due) - today)
    if (idx < 14) forecast[idx].n++
  }

  // ---------- Erreurs ----------
  const exRows = group(sorted, (l) => l.exercise)
  const byExercise = [...exRows].map(([k, rows]) => rateOf(k, EXERCISE_LABEL[k] ?? k, rows)).sort((a, b) => a.rate - b.rate)
  const byKind = [...group(wordLogs, (l) => byId.get(l.itemId)?.kind)].map(([k, rows]) => rateOf(k, KIND_LABEL[k as Kind] ?? k, rows)).sort((a, b) => a.rate - b.rate)
  const byTheme = [...group(wordLogs.flatMap((l) => (byId.get(l.itemId)?.themes ?? []).map((t) => ({ t, correct: l.correct }))), (x) => x.t)]
    .map(([k, rows]) => rateOf(k, k.charAt(0).toUpperCase() + k.slice(1), rows))
    .filter((r) => r.n >= 5)
    .sort((a, b) => a.rate - b.rate)
  const tenseOf = (l: LogRow) => {
    const t = l.tense ?? byId.get(l.itemId)?.tense
    return t ? tenseKey(t) : undefined
  }
  const byTense = [...group(sorted, tenseOf)].map(([k, rows]) => rateOf(k, k.charAt(0).toUpperCase() + k.slice(1), rows)).sort((a, b) => a.rate - b.rate)
  const byHour = HOURS.map(([k, label, from, to]) =>
    rateOf(
      k,
      label,
      sorted.filter((l) => {
        const h = new Date(l.at).getHours()
        const hh = h < 5 ? h + 24 : h
        return hh >= from && hh < to
      }),
    ),
  )

  // Vitesse : médiane des bonnes réponses chronométrées (hors « Associer » et auto-évaluation).
  const speed: Analytics['speed'] = []
  for (let w = 7; w >= 0; w--) {
    const from = addDays(monday, -w * 7)
    const to = addDays(from, 7)
    const ms = sorted
      .filter((l) => l.correct && l.ms > 300 && l.ms < 60000 && l.exercise !== 'say' && new Date(l.at) >= from && new Date(l.at) < to)
      .map((l) => l.ms)
    speed.push({ week: dayKeyOf(from), ms: median(ms), n: ms.length })
  }

  const worstWords: WordErrors[] = [...byItem]
    .map(([id, rows]) => {
      const it = byId.get(id)!
      const wrong = rows.filter((r) => !r.correct).length
      return { id, pt: it.pt, fr: it.fr, n: rows.length, wrong, rate: (rows.length - wrong) / rows.length, hard: hard.has(id) }
    })
    .filter((w) => w.wrong > 0)
    .sort((a, b) => b.wrong - a.wrong || a.rate - b.rate)
    .slice(0, 10)

  const conf = new Map<string, Confusion>()
  for (const l of wordLogs) {
    if (l.correct || !l.given) continue
    const it = byId.get(l.itemId)!
    const exp = expectedFor(it, l.exercise, l.at)
    if (!exp || exp.text.trim().toLowerCase() === l.given.trim().toLowerCase()) continue
    const k = `${l.itemId}|${l.given.trim().toLowerCase()}`
    const c = conf.get(k)
    if (c) c.count++
    else conf.set(k, { id: l.itemId, expected: exp.text, given: l.given.trim(), count: 1, fr: exp.fr })
  }
  const confusions = [...conf.values()].sort((a, b) => b.count - a.count).slice(0, 8)

  // ---------- Phrases de synthèse ----------
  const insights: string[] = []
  const enough = (r: Rate) => r.n >= 8
  const exEnough = byExercise.filter(enough)
  if (exEnough.length >= 2) {
    const worst = exEnough[0]
    const best = exEnough[exEnough.length - 1]
    if (best.rate - worst.rate >= 0.1)
      insights.push(`Ton point faible : « ${worst.label} » (${pct(worst.rate)} de réussite). Ton point fort : « ${best.label} » (${pct(best.rate)}).`)
  }
  if (retention.n >= 10 && retention.prevN >= 10) {
    const diff = Math.round((retention.rate - retention.prevRate) * 100)
    if (diff >= 3) insights.push(`Tu retiens mieux qu’il y a un mois : ${pct(retention.rate)} de rappels réussis (+${diff} points).`)
    else if (diff <= -3) insights.push(`Ta rétention baisse (${pct(retention.rate)}, ${diff} points en un mois) : des révisions plus régulières aideraient.`)
  } else if (retention.n >= 10) {
    insights.push(`Quand un mot revient un autre jour, tu le retrouves du premier coup ${pct(retention.rate)} du temps.`)
  }
  const tEnough = byTense.filter(enough)
  if (tEnough.length >= 2 && tEnough[tEnough.length - 1].rate - tEnough[0].rate >= 0.1)
    insights.push(`Le temps qui te pose le plus de problèmes : ${tEnough[0].label.toLowerCase()} (${pct(tEnough[0].rate)}).`)
  const hEnough = byHour.filter((r) => r.n >= 15)
  if (hEnough.length >= 2) {
    const best = [...hEnough].sort((a, b) => b.rate - a.rate)[0]
    const worst = [...hEnough].sort((a, b) => a.rate - b.rate)[0]
    if (best.rate - worst.rate >= 0.08) insights.push(`Tu réussis mieux ${best.key === 'matin' ? 'le matin' : best.key === 'aprem' ? 'l’après-midi' : best.key === 'soir' ? 'le soir' : 'la nuit'} (${pct(best.rate)}) que ${worst.key === 'matin' ? 'le matin' : worst.key === 'aprem' ? 'l’après-midi' : worst.key === 'soir' ? 'le soir' : 'la nuit'} (${pct(worst.rate)}).`)
  }
  const sp = speed.filter((s) => s.n >= 10)
  if (sp.length >= 2) {
    const a = sp[0].ms
    const b = sp[sp.length - 1].ms
    if (a - b >= 300) insights.push(`Tu réponds plus vite : ${(b / 1000).toFixed(1).replace('.', ',')} s en moyenne contre ${(a / 1000).toFixed(1).replace('.', ',')} s il y a quelques semaines. Les mots deviennent automatiques.`)
  }
  if (confusions[0] && confusions[0].count >= 2)
    insights.push(`Confusion fréquente : « ${confusions[0].given} » au lieu de « ${confusions[0].expected} » (${confusions[0].count} fois).`)

  const totalCorrect = sorted.filter((l) => l.correct).length
  return {
    learned: learnedCards.length,
    levels,
    totalAnswers: sorted.length,
    totalCorrect,
    studyMs: sorted.reduce((s, l) => s + Math.min(Math.max(l.ms, 0), 60000), 0),
    activeDays: byDay.size,
    bestStreak,
    retention,
    recallToday,
    atRisk,
    heatmap,
    daily,
    growth,
    forecast,
    byExercise,
    byKind,
    byTheme,
    byTense,
    byHour,
    speed,
    worstWords,
    confusions,
    insights,
  }
}
