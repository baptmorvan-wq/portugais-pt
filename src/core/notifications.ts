// Notifications de Fala (app iPhone) : tout est calculé ici, sans serveur.
// Les notifications sont programmées à l'avance sur le téléphone (notifications locales) et
// reprogrammées à chaque ouverture de l'accueil, donc après chaque leçon.
//
// Trois sortes :
// - les mots difficiles, deux fois par jour par défaut : le mot portugais et sa traduction,
//   pour les croiser plus souvent sans ouvrir l'app (apprentissage passif) ;
// - le rappel de la leçon du jour, le soir, si elle n'est pas faite ;
// - la « dernière chance », 2 h avant minuit, avec Sardi fâchée, si la série va s'arrêter.
// Une leçon terminée annule les rappels du jour (reprogrammation à l'accueil).

export interface NotifPrefs {
  /** Rappel de la leçon du jour, le soir, si elle n'est pas faite. */
  lesson: boolean
  /** Heure du rappel (minutes depuis minuit). */
  lessonAt: number
  /** Mots difficiles envoyés par jour (0 = aucun). */
  wordsPerDay: number
  /** « Dernière chance », 2 h avant minuit. */
  lastChance: boolean
}

export const DEFAULT_NOTIF: NotifPrefs = { lesson: true, lessonAt: 19 * 60, wordsPerDay: 2, lastChance: true }

export const LESSON_TIMES = [8 * 60, 12 * 60, 18 * 60, 19 * 60, 20 * 60, 21 * 60]
export const WORDS_PER_DAY_CHOICES = [0, 1, 2, 3]
/** Dernière chance : 2 h avant minuit. */
export const LAST_CHANCE_AT = 22 * 60

/** Heures des mots difficiles selon leur nombre par jour (loin du rappel du soir). */
export const WORD_TIMES: Record<number, number[]> = {
  0: [],
  1: [13 * 60],
  2: [12 * 60 + 30, 17 * 60 + 30],
  3: [10 * 60, 14 * 60, 17 * 60 + 30],
}

/** Jours programmés à l'avance pour les mots (l'app est rouverte bien avant, en temps normal). */
export const WORD_DAYS = 7
/** Jours sans leçon après lesquels Sardi relance encore (puis elle se tait). */
export const COMEBACK_DAYS = [2, 3, 5, 7, 10, 14]

export interface NotifWord {
  id: string
  pt: string
  fr: string
  tip?: string
}

export interface PlanInput {
  now: Date
  /** Au moins une leçon terminée aujourd'hui. */
  lessonDone: boolean
  /** Série actuelle (jours d'affilée avec une leçon, aujourd'hui compris s'il est fait). */
  streak: number
  /** Mots à revoir aujourd'hui. */
  due: number
  /** Mots à montrer, les plus difficiles d'abord. */
  words: NotifWord[]
  prefs: NotifPrefs
}

export type NotifKind = 'word' | 'lesson' | 'last' | 'comeback'

export interface PlannedNotif {
  /** Identifiant stable (même créneau = même numéro). */
  id: number
  kind: NotifKind
  at: Date
  title: string
  body: string
  /** Lien ouvert quand on touche la notification. */
  url?: string
  /** Image jointe (dossier public/notif/ de l'app). */
  image?: 'sardi' | 'sardi-fachee'
}

function at(now: Date, dayOffset: number, minutes: number): Date {
  const d = new Date(now)
  d.setHours(0, 0, 0, 0)
  d.setDate(d.getDate() + dayOffset)
  d.setHours(Math.floor(minutes / 60), minutes % 60, 0, 0)
  return d
}

/** Numéro de jour local (pour faire tourner les mots et les textes d'un jour à l'autre). */
function dayNumber(d: Date): number {
  return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000)
}

/** Astuce sans le gras Markdown (une notification n'affiche que du texte brut). */
export function plainTip(tip: string): string {
  return tip.replace(/\*\*(.+?)\*\*/g, '$1').replace(/\*/g, '').trim()
}

const pick = <T>(list: T[], n: number): T => list[((n % list.length) + list.length) % list.length]

const jours = (n: number) => `${n} jour${n > 1 ? 's' : ''}`

const LESSON_TEXTS: [string, string][] = [
  ['C’est l’heure de ta leçon', 'Sardi t’attend : cinq minutes de portugais ?'],
  ['Um minutinho ?', 'Ta leçon du jour prend cinq minutes.'],
  ['Olá !', 'Tes mots ont besoin de toi aujourd’hui.'],
  ['Leçon du jour', 'Une petite leçon avant ce soir ?'],
]

const COMEBACK_TEXTS: [string, string][] = [
  ['Sardi s’ennuie', 'Tes mots commencent à s’effacer. Une petite leçon pour les rattraper ?'],
  ['Tu nous manques', 'Une leçon de cinq minutes pour repartir ?'],
  ['Saudades…', 'Sardi garde tes mots au chaud. Reviens quand tu veux.'],
]

function lessonText(n: number, due: number, streak: number): [string, string] {
  const [title, body] = pick(LESSON_TEXTS, n)
  if (due > 0) return [title, `${due} mot${due > 1 ? 's' : ''} à revoir. ${streak > 0 ? `Garde ta série de ${jours(streak)}.` : 'Cinq minutes suffisent.'}`]
  if (streak > 0) return [title, `${body} Ta série : ${jours(streak)}.`]
  return [title, body]
}

function lastChanceText(streak: number): [string, string] {
  if (streak > 0) return ['Dernière chance !', `Ta série de ${jours(streak)} s’arrête à minuit. Sardi n’est pas contente.`]
  return ['Plus que 2 heures', 'Fais ta leçon du jour avant minuit. Sardi te regarde.']
}

/**
 * Toutes les notifications à programmer à partir de maintenant.
 * - Aujourd'hui, leçon pas faite : rappel du soir et dernière chance.
 * - Demain : si la leçon est faite aujourd'hui, la série est en jeu demain (rappel + dernière chance).
 *   Sinon, elle sera déjà retombée : Sardi relance doucement.
 * - Les jours suivants : l'app n'a pas été rouverte (sinon tout serait reprogrammé), donc
 *   la série est perdue ; Sardi relance de moins en moins souvent, puis se tait.
 */
export function planNotifications(inp: PlanInput): PlannedNotif[] {
  const { now, prefs } = inp
  const out: PlannedNotif[] = []
  const today = dayNumber(now)
  const add = (n: Omit<PlannedNotif, 'id'>, day: number, slot: number) => {
    if (n.at.getTime() <= now.getTime() + 60000) return
    out.push({ ...n, id: 1000 + day * 10 + slot })
  }

  // Mots difficiles : un mot différent par créneau, en tournant dans la liste d'un jour à l'autre.
  const times = WORD_TIMES[Math.max(0, Math.min(3, prefs.wordsPerDay))] ?? []
  if (inp.words.length && times.length) {
    for (let day = 0; day < WORD_DAYS; day++)
      times.forEach((t, slot) => {
        const w = pick(inp.words, (today + day) * times.length + slot)
        const tip = w.tip ? plainTip(w.tip) : ''
        add(
          { kind: 'word', at: at(now, day, t), title: w.pt, body: tip ? `${w.fr}\n${tip}` : w.fr, url: `fala://mots-difficiles?mot=${encodeURIComponent(w.id)}` },
          day,
          slot,
        )
      })
  }

  const lessonAt = prefs.lessonAt
  // Aujourd'hui.
  if (!inp.lessonDone) {
    if (prefs.lesson) {
      const [title, body] = lessonText(today, inp.due, inp.streak)
      add({ kind: 'lesson', at: at(now, 0, lessonAt), title, body, url: 'fala://lecon', image: 'sardi' }, 0, 5)
    }
    if (prefs.lastChance) {
      const [title, body] = lastChanceText(inp.streak)
      add({ kind: 'last', at: at(now, 0, LAST_CHANCE_AT), title, body, url: 'fala://lecon', image: 'sardi-fachee' }, 0, 6)
    }
  }
  // Demain.
  if (inp.lessonDone) {
    if (prefs.lesson) {
      const [title, body] = lessonText(today + 1, 0, inp.streak)
      add({ kind: 'lesson', at: at(now, 1, lessonAt), title, body, url: 'fala://lecon', image: 'sardi' }, 1, 5)
    }
    if (prefs.lastChance) {
      const [title, body] = lastChanceText(inp.streak)
      add({ kind: 'last', at: at(now, 1, LAST_CHANCE_AT), title, body, url: 'fala://lecon', image: 'sardi-fachee' }, 1, 6)
    }
  } else if (prefs.lesson) {
    const [title, body] = pick(COMEBACK_TEXTS, today + 1)
    add({ kind: 'comeback', at: at(now, 1, lessonAt), title, body, url: 'fala://lecon', image: 'sardi' }, 1, 5)
  }
  // Plus tard : relances espacées (comptées depuis la dernière leçon).
  if (prefs.lesson) {
    for (const k of COMEBACK_DAYS) {
      const day = inp.lessonDone ? k : k - 1
      if (day < 2) continue
      const [title, body] = pick(COMEBACK_TEXTS, today + day)
      add({ kind: 'comeback', at: at(now, day, lessonAt), title, body, url: 'fala://lecon', image: 'sardi' }, day, 5)
    }
  }
  return out.sort((a, b) => a.at.getTime() - b.at.getTime())
}

/**
 * Grande bannière du soir sur l'accueil (comme celle de Duolingo) : à partir de 22 h,
 * tant que la leçon du jour n'est pas faite. Renvoie le temps restant avant minuit (ms), sinon null.
 */
export function lastChanceLeft(now: Date, lessonDone: boolean): number | null {
  if (lessonDone) return null
  const minutes = now.getHours() * 60 + now.getMinutes()
  if (minutes < LAST_CHANCE_AT) return null
  const midnight = new Date(now)
  midnight.setHours(24, 0, 0, 0)
  return midnight.getTime() - now.getTime()
}
