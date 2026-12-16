// Mots difficiles : repérés à partir de l'historique des réponses, retravaillés
// plus souvent, puis retirés de la liste quand le taux de réussite est suffisant.
// Tout est recalculé depuis le journal des réponses : rien à migrer, et les
// réponses données avant l'ajout de cette fonction comptent aussi.

/** Un mot devient difficile s'il a au moins 3 erreurs sur ses 8 dernières réponses. */
export const ENTRY_WINDOW = 8
export const ENTRY_ERRORS = 3

/**
 * Il redevient « connu » quand, en même temps :
 * - au moins 80 % de bonnes réponses sur les 10 dernières ;
 * - les 3 dernières réponses sont justes ;
 * - il a été réussi au moins 2 jours différents depuis qu'il est difficile
 *   (réussir 3 fois de suite le même soir ne prouve pas qu'on le retient).
 */
export const EXIT_WINDOW = 10
export const EXIT_RATE = 0.8
export const EXIT_STREAK = 3
export const EXIT_DAYS = 2

export const EXIT_RULE = `Il sort de la liste quand tu as au moins ${EXIT_RATE * 100} % de bonnes réponses sur les ${EXIT_WINDOW} dernières, les ${EXIT_STREAK} dernières justes, sur au moins ${EXIT_DAYS} jours différents.`
export const ENTRY_RULE = `Un mot devient difficile quand tu fais au moins ${ENTRY_ERRORS} erreurs sur tes ${ENTRY_WINDOW} dernières réponses.`

export interface Attempt {
  at: Date
  correct: boolean
}

export interface Difficulty {
  hard: boolean
  /** Moment où le mot est (re)devenu difficile. */
  since?: Date
  /** Moment où il est sorti de la liste pour la dernière fois. */
  clearedAt?: Date
  /** Taux de réussite sur les 10 dernières réponses (0 à 1). */
  rate: number
  /** Nombre de réponses prises en compte dans ce taux. */
  count: number
  /** Bonnes réponses d'affilée (les plus récentes). */
  streak: number
  /** Jours différents où le mot a été réussi depuis qu'il est difficile. */
  days: number
}

function localDay(d: Date): string {
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`
}

/** Rejoue l'historique d'un mot (dans l'ordre chronologique) pour savoir s'il est difficile. */
export function analyse(attempts: Attempt[]): Difficulty {
  const sorted = [...attempts].sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime())
  const recent: boolean[] = []
  let hard = false
  let since: Date | undefined
  let clearedAt: Date | undefined
  let streak = 0
  let days = new Set<string>()
  for (const a of sorted) {
    recent.push(a.correct)
    streak = a.correct ? streak + 1 : 0
    if (!hard) {
      const errors = recent.slice(-ENTRY_WINDOW).filter((c) => !c).length
      if (!a.correct && errors >= ENTRY_ERRORS) {
        hard = true
        since = new Date(a.at)
        days = new Set()
      }
      continue
    }
    if (a.correct) days.add(localDay(new Date(a.at)))
    if (meetsExit(recent, streak, days.size)) {
      hard = false
      clearedAt = new Date(a.at)
    }
  }
  const last = recent.slice(-EXIT_WINDOW)
  return {
    hard,
    since: hard ? since : undefined,
    clearedAt,
    rate: last.length ? last.filter(Boolean).length / last.length : 0,
    count: last.length,
    streak,
    days: hard ? days.size : 0,
  }
}

function meetsExit(recent: boolean[], streak: number, days: number): boolean {
  const last = recent.slice(-EXIT_WINDOW)
  const rate = last.filter(Boolean).length / last.length
  return rate >= EXIT_RATE && streak >= EXIT_STREAK && days >= EXIT_DAYS
}

/** Avancement vers la sortie, de 0 à 1, pour une barre de progression. */
export function exitProgress(d: Difficulty): number {
  if (!d.hard) return 1
  const r = Math.min(1, d.rate / EXIT_RATE)
  const s = Math.min(1, d.streak / EXIT_STREAK)
  const j = Math.min(1, d.days / EXIT_DAYS)
  return (r + s + j) / 3
}

/** Ce qu'il manque encore, en une phrase courte. */
export function exitHint(d: Difficulty): string {
  if (!d.hard) return 'Connu à nouveau'
  const parts: string[] = []
  parts.push(`${Math.round(d.rate * 100)} % de réussite récente (objectif ${EXIT_RATE * 100} %)`)
  if (d.streak < EXIT_STREAK) parts.push(`${d.streak}/${EXIT_STREAK} bonnes d’affilée`)
  if (d.days < EXIT_DAYS) parts.push(`réussi ${d.days}/${EXIT_DAYS} jours`)
  return parts.join(' · ')
}

/**
 * Mots qui s'oublient encore et encore (comme « pronto ») : un mot sorti de la liste des difficiles
 * depuis moins de 60 jours, ou oublié au moins 3 fois (FSRS « lapses »), ne fait pas de grand saut.
 * Son écart avant la prochaine révision au plus double à chaque réussite : 2, 4, 8, 16 jours… (21 au plus),
 * au lieu des longs intervalles que FSRS peut donner d'un coup.
 */
export const FRAGILE_LAPSES = 3
export const FRAGILE_AFTER_CLEARED_DAYS = 60
export const FRAGILE_MAX_GAP = 21

export function isFragile(d: Difficulty | undefined, lapses: number, now: Date): boolean {
  if (d?.hard) return false
  if (lapses >= FRAGILE_LAPSES) return true
  return !!d?.clearedAt && now.getTime() - new Date(d.clearedAt).getTime() < FRAGILE_AFTER_CLEARED_DAYS * 86400000
}

/** Écart maximal (jours) avant la prochaine révision d'un mot fragile, d'après l'écart qu'il vient de tenir. */
export function fragileMaxGap(lastGapDays: number): number {
  return Math.min(FRAGILE_MAX_GAP, Math.max(2, Math.round(lastGapDays * 2)))
}
