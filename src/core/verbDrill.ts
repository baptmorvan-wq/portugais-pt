// Section Verbes : choix des formes à travailler et corrigé qui diagnostique l'erreur.
//
// Deux sortes de cartes de répétition espacée (FSRS) :
// - « forme » pour une case irrégulière d'un verbe (fazer, passé, eu → fiz) : elle s'apprend telle quelle ;
// - « motif » pour une case régulière (verbes en -ar, passé, nós → -ámos) : à chaque révision,
//   un verbe différent du même groupe, pour que la règle se généralise.
import { isIrregularCell, personMarker, phrasesFor, shortTense, type VerbData, type VerbEntry, type VerbPhrase } from './verbs'
import { isDue, Rating, type CardRecord, type Grade } from './srs'
import { shuffle, type Rng } from './rng'
import { stripAccents } from './text'
import { allUnits, openUnits } from './units'

export interface DrillItem {
  inf: string
  tense: string
  person: number
  answer: string
  cardId: string
  kind: 'forme' | 'motif'
  /** Phrase où dire la forme (absente : ancien exercice « pronom + infinitif + temps »). */
  phrase?: VerbPhrase
  /** « Réponds » : une question entendue (fizeste ?), on répond en changeant de personne (fiz). */
  reply?: boolean
  /** « Change une chose » : la même phrase, une seule différence (« Et avec nous ? »). */
  twist?: string
  /** Forme déjà réussie au moins une fois : en cas d'erreur, un indice et un 2e essai (sinon, le modèle). */
  seen?: boolean
  /** Reprise d'une forme ratée plus tôt dans la séance (autre phrase). */
  again?: boolean
}

/** Combien d'items plus loin revient une forme ratée. */
export const RETEST_GAP = 3

/**
 * Une forme ratée revient plus loin dans la même séance, dans une autre phrase
 * (réapprentissage : la réussir avant de la quitter, sans réciter la même phrase).
 */
export function retestOf(item: DrillItem, data: VerbData, rng: Rng): DrillItem | null {
  if (item.again) return null
  const v = data.verbs[item.inf]
  if (!v) return null
  const all = phrasesFor(v, item.tense, item.person)
  const others = all.filter((p) => p.pt !== item.phrase?.pt)
  const phrase = others.length ? others[Math.floor(rng() * others.length)] : item.phrase
  const { twist: _t, reply: _r, ...rest } = item
  void _t
  void _r
  const out: DrillItem = { ...rest, again: true, seen: true }
  if (phrase) {
    out.phrase = phrase
    if (phrase.q && rng() < 0.5) out.reply = true
  } else delete out.phrase
  return out
}

/** Une phrase sur deux qui s'y prête devient une question à laquelle répondre. */
export function withReplies(items: DrillItem[], rng: Rng): DrillItem[] {
  return items.map((i) => (i.phrase?.q && rng() < 0.5 ? { ...i, reply: true } : i))
}

const FR_WHO = ['moi', 'toi', 'lui', 'nous', 'eux']

/**
 * « Change une chose » : juste après une bonne réponse, la même action avec une seule différence,
 * la personne ou le moment. Relie les formes entre elles plutôt que de les apprendre une à une.
 */
export function twistOf(item: DrillItem, data: VerbData, tenses: string[], rng: Rng): DrillItem | null {
  const v = data.verbs[item.inf]
  if (!v?.phrases || item.twist) return null
  const make = (tense: string, person: number, twist: string): DrillItem | null => {
    const phrase = v.phrases?.[tense]?.[person]
    const answer = v.tenses[tense]?.[person] ?? phrase?.ans
    if (!phrase || !answer) return null
    const { id, kind } = cardIdFor(v, tense, person, data)
    return { inf: v.inf, tense, person, answer, cardId: id, kind, phrase, twist }
  }
  const other = tenses.filter((t) => t !== item.tense && t !== 'Impératif' && v.phrases?.[t]?.[item.person])
  if (other.length && rng() < 0.5) {
    const t = other[Math.floor(rng() * other.length)]
    const marker = v.phrases[t]![item.person]!.cue.split(',')[0]
    return make(t, item.person, `Et ${marker.toLowerCase().replace(/….*$/, '')} ?`)
  }
  const persons = [0, 1, 2, 3, 4].filter((p) => p !== item.person && v.phrases?.[item.tense]?.[p])
  if (!persons.length) return null
  const p = persons[Math.floor(rng() * persons.length)]
  return make(item.tense, p, `Et pour ${FR_WHO[p]} ?`)
}

export const PERSONS_FR = ['je', 'tu', 'il / elle', 'nous', 'ils / elles']

/** Identifiant de carte : rangé avec les cartes de mots, mais jamais dans le catalogue. */
export function cardIdFor(v: VerbEntry, tense: string, person: number, data: VerbData): { id: string; kind: DrillItem['kind'] } {
  const st = data.structures?.[tense]
  if (st) return { id: `vs:${st.key}:${person}`, kind: 'motif' }
  const t = data.tenses.indexOf(tense)
  if (isIrregularCell(v, tense, person)) return { id: `vb:${v.inf}:${t}:${person}`, kind: 'forme' }
  return { id: `vp:${v.group}:${t}:${person}`, kind: 'motif' }
}

export function isVerbCardId(id: string): boolean {
  return id.startsWith('vb:') || id.startsWith('vp:') || id.startsWith('vs:')
}

/** Temps (ou structure) d'une carte de verbe. */
export function tenseOfCard(id: string, data: VerbData): string | undefined {
  const s = /^vs:([^:]+):/.exec(id)
  if (s) return Object.entries(data.structures ?? {}).find(([, x]) => x.key === s[1])?.[0]
  const m = /^v[bp]:[^:]+:(\d+):/.exec(id)
  return m ? data.tenses[Number(m[1])] : undefined
}

export function openTenses(data: VerbData, cards: Map<string, CardRecord>): string[] {
  // Branche Conjugaison : un temps est ouvert dès qu'une de ses unités l'est.
  const open = openUnits(data, cards)
  const ts = [...new Set(allUnits(data).filter((u) => open.has(u.id)).map((u) => u.tense))]
  return ts.length ? ts : ['Présent']
}

/**
 * Choisit `n` formes parmi les verbes connus et les temps demandés :
 * d'abord les cartes dues, puis les nouvelles, puis les moins bien sues.
 * L'ordre final est mélangé : les temps alternent (plus efficace que par blocs, une fois chaque temps vu seul).
 */
export function pickDrill(
  data: VerbData,
  infs: string[],
  tenses: string[],
  cards: Map<string, CardRecord>,
  n: number,
  rng: Rng,
  now = new Date(),
  /** Cartes permises (unités ouvertes) ; par défaut toutes. */
  allow: (cardId: string) => boolean = () => true,
): DrillItem[] {
  const byCard = new Map<string, DrillItem[]>()
  for (const inf of infs) {
    const v = data.verbs[inf]
    if (!v) continue
    for (const tense of tenses) {
      const forms = v.tenses[tense] ?? v.phrases?.[tense]?.map((r) => r?.ans ?? '')
      // Hors des temps de base, on ne travaille que dans une phrase (impératif « tu », se/quando…).
      const needPhrase = !(data.practice ?? []).includes(tense)
      forms?.forEach((answer, person) => {
        if (!answer) return
        if (needPhrase && !v.phrases?.[tense]?.[person]) return
        const { id, kind } = cardIdFor(v, tense, person, data)
        if (!allow(id)) return
        const l = byCard.get(id) ?? []
        // Une situation au hasard parmi celles du verbe : pas toujours la même phrase.
        const all = phrasesFor(v, tense, person)
        const phrase = all.length ? all[Math.floor(rng() * all.length)] : undefined
        const seen = (cards.get(id)?.correct ?? 0) > 0
        l.push({ inf, tense, person, answer, cardId: id, kind, seen, ...(phrase ? { phrase } : {}) })
        byCard.set(id, l)
      })
    }
  }
  const ids = shuffle([...byCard.keys()], rng)
  const score = (id: string) => {
    const c = cards.get(id)
    if (!c) return 1 // nouvelle
    if (isDue(c, now)) return c.lastCorrect === false ? -1 : 0 // à revoir, les ratées (dont les fautes de l'oral) d'abord
    return 2 + c.fsrs.stability / 100
  }
  const chosen = ids.sort((a, b) => score(a) - score(b)).slice(0, n)
  return shuffle(chosen.map((id) => pickOne(byCard.get(id)!, rng)), rng)
}

/** Une carte « motif » se travaille sur un verbe au hasard, de préférence dans une phrase. */
function pickOne(opts: DrillItem[], rng: Rng): DrillItem {
  const withPhrase = opts.filter((o) => o.phrase)
  const pool = withPhrase.length ? withPhrase : opts
  return pool[Math.floor(rng() * pool.length)]
}

/** Note FSRS d'une bonne réponse selon le temps mis : juste mais lent = « presque ». */
export function gradeForSpeed(ms: number, mode: 'oral' | 'ecrit', firstTry = true): Grade {
  if (!firstTry) return Rating.Hard
  if (mode === 'oral') return ms <= ORAL_SLOW_MS ? Rating.Good : Rating.Hard
  return ms <= WRITTEN_FAST_MS ? Rating.Easy : ms <= WRITTEN_SLOW_MS ? Rating.Good : Rating.Hard
}
export const ORAL_SLOW_MS = 6000

/**
 * Réponse « rapide » (maîtrise) : dite en 3 s à l'oral après la consigne. Les autres modes ont leur propre
 * seuil, car le temps mesuré n'est pas le même (taper ; question entendue puis micro ; choisir).
 */
export const FAST_MS: Record<string, number> = { oral: 3000, ecrit: 5000, micro: 6000, choix: 4000, auto: 6000 }
export function isFast(mode: string, ms: number | undefined): boolean {
  return !!ms && ms > 0 && ms <= (FAST_MS[mode] ?? 3000)
}
export const WRITTEN_FAST_MS = 5000
export const WRITTEN_SLOW_MS = 10000

/** Enlève le pronom en enclise pour comparer la forme seule (levantámo-nos → levantámos). */
export function splitClitic(chunk: string, person: number): { form: string; clitic: string } {
  const m = /^(.+)-(me|te|se|nos)$/.exec(chunk)
  if (!m) return { form: chunk, clitic: '' }
  return { form: person === 3 && m[2] === 'nos' ? m[1] + 's' : m[1], clitic: m[2] }
}

/** Nombre de cartes de verbes à revoir aujourd'hui. */
export function dueVerbCards(cards: Map<string, CardRecord>, now = new Date()): number {
  let n = 0
  for (const c of cards.values()) if (isVerbCardId(c.id) && isDue(c, now)) n++
  return n
}

// --- Corrigé -----------------------------------------------------------------

const END: Record<string, Record<string, string[]>> = {
  ar: {
    'Présent': ['o', 'as', 'a', 'amos', 'am'],
    'Passé (pretérito perfeito)': ['ei', 'aste', 'ou', 'ámos', 'aram'],
    'Imparfait': ['ava', 'avas', 'ava', 'ávamos', 'avam'],
  },
  er: {
    'Présent': ['o', 'es', 'e', 'emos', 'em'],
    'Passé (pretérito perfeito)': ['i', 'este', 'eu', 'emos', 'eram'],
    'Imparfait': ['ia', 'ias', 'ia', 'íamos', 'iam'],
  },
  ir: {
    'Présent': ['o', 'es', 'e', 'imos', 'em'],
    'Passé (pretérito perfeito)': ['i', 'iste', 'iu', 'imos', 'iram'],
    'Imparfait': ['ia', 'ias', 'ia', 'íamos', 'iam'],
  },
}
const FUT = ['ei', 'ás', 'á', 'emos', 'ão']
const COND = ['ia', 'ias', 'ia', 'íamos', 'iam']

/** Ce que donnerait la règle régulière (pour reconnaître « fazi » au lieu de « fiz »). */
export function regularGuess(inf: string, tense: string, person: number): string | undefined {
  const g = inf.slice(-2)
  if (tense === 'Futur') return inf + FUT[person]
  if (tense === 'Conditionnel') return inf + COND[person]
  const e = END[g]?.[tense]
  return e ? inf.slice(0, -2) + e[person] : undefined
}

export type DiagKind = 'personne' | 'temps' | 'accent' | 'regulier' | 'autre'
export type Diagnosis = { ok: true } | { ok: false; kind: DiagKind; hint: string }

const MARK_HINT = ['', 'la marque de « tu » est -s (-ste au passé)', '', 'la marque de « nós » est -mos', 'la marque de « eles » est -m (ou -ão)']

function clean(s: string, pronoun: string): string {
  let w = s.trim().toLowerCase().replace(/[.!?]+$/, '').replace(/\s+/g, ' ')
  // « nós fizemos » est accepté : on enlève le pronom.
  for (const p of [pronoun, 'eu', 'tu', 'ele', 'ela', 'você', 'nós', 'eles', 'elas', 'vocês']) if (w.startsWith(p + ' ')) w = w.slice(p.length + 1)
  return w
}

/**
 * Compare la réponse tapée à la forme attendue et explique l'erreur sans donner la réponse,
 * pour laisser une deuxième chance (se corriger soi-même retient mieux que lire la correction).
 */
export function diagnose(given: string, item: DrillItem, v: VerbEntry, data: VerbData): Diagnosis {
  const st = data.structures?.[item.tense]
  if (st) return diagnoseStructure(clean(given, data.sayPronouns?.[item.person] ?? ''), item, st, data)
  let w = clean(given, data.sayPronouns?.[item.person] ?? '')
  const want = item.phrase?.ans
  const pro = want ? /^(me|te|se|nos) (.+)$/.exec(want) : null
  if (want && pro) {
    // Après se / quando, le pronom passe avant le verbe (se te levantares).
    if (w === want) return { ok: true }
    if (w === item.answer) return { ok: false, kind: 'autre', hint: `Bonne forme ! Après se / quando, le pronom passe avant le verbe : « ${pro[1]} … ».` }
    w = w.replace(/^(me|te|se|nos) /, '').replace(/-(me|te|se|nos)$/, '')
  } else if (want && want !== item.answer) {
    // Verbe pronominal : la forme + son pronom (levanto-me).
    if (w === want) return { ok: true }
    const { form, clitic } = splitClitic(w, item.person)
    const need = splitClitic(want, item.person).clitic
    if (form === item.answer) return { ok: false, kind: 'autre', hint: clitic ? `Bonne forme, mais le pronom est « -${need} ».` : `Bonne forme ! Il manque le pronom : « -${need} » après le verbe.` }
    w = form
  }
  if (w === item.answer) return { ok: true }
  if (!w) return { ok: false, kind: 'autre', hint: 'Écris la forme, même si tu n’es pas sûr : se tromper puis corriger fait retenir.' }
  const tName = shortTense(item.tense)
  // La forme existe ailleurs dans la conjugaison du verbe ?
  const same: [string, number][] = []
  for (const [t, forms] of Object.entries(v.tenses)) if (t !== 'Impératif') forms.forEach((f, p) => f === w && same.push([t, p]))
  if (same.length) {
    const samePerson = same.find(([, p]) => p === item.person)
    const sameTense = same.find(([t]) => t === item.tense)
    if (samePerson) {
      const [t] = samePerson
      if (item.tense.startsWith('Passé') && t === 'Présent' && item.person === 3 && v.group === '-ar')
        return { ok: false, kind: 'temps', hint: `« ${w} », c’est le présent. Au passé, « nós » des verbes en -ar prend un accent : -ámos.` }
      return { ok: false, kind: 'temps', hint: `« ${w} » est bien la forme de « ${data.persons[item.person].split(' / ')[0]} », mais au ${shortTense(t)}. Ici, on veut le ${tName}.` }
    }
    if (sameTense) {
      const [, p] = sameTense
      const mark = MARK_HINT[item.person]
      return {
        ok: false,
        kind: 'personne',
        hint: `Bon temps ! Mais « ${w} » est la forme de « ${data.persons[p].split(' / ')[0]} ». Il faut celle de « ${data.persons[item.person].split(' / ')[0]} »${mark ? ` : ${mark}` : ''}.`,
      }
    }
    const [t, p] = same[0]
    return { ok: false, kind: 'temps', hint: `« ${w} » existe, mais c’est ${shortTense(t)}, « ${data.persons[p].split(' / ')[0]} ». Ici : ${tName}, « ${data.persons[item.person].split(' / ')[0]} ».` }
  }
  if (stripAccents(w) === stripAccents(item.answer)) return { ok: false, kind: 'accent', hint: 'Presque ! Seul un accent ne va pas. Regarde bien les voyelles.' }
  const reg = regularGuess(v.inf, item.tense, item.person)
  if (reg && w === reg && isIrregularCell(v, item.tense, item.person)) {
    const fam = v.family ? ` (famille « ${v.family} »)` : ''
    return { ok: false, kind: 'regulier', hint: `Bonne logique : c’est ce que donnerait la règle. Mais ${v.inf} est irrégulier ici${fam}.` }
  }
  const [, wantMark] = personMarker(item.answer, item.person)
  if (wantMark && !w.endsWith(wantMark)) return { ok: false, kind: 'personne', hint: `Regarde la fin du mot : ${MARK_HINT[item.person]}.` }
  return { ok: false, kind: 'autre', hint: `Pas tout à fait. Indice : la forme commence par « ${item.answer.slice(0, 2)}… ».` }
}

/** vou fazer / estou a fazer : l'auxiliaire porte la personne, l'infinitif ne change pas. */
function diagnoseStructure(w: string, item: DrillItem, st: { aux: string; link: string }, data: VerbData): Diagnosis {
  if (w === item.answer) return { ok: true }
  if (stripAccents(w) === stripAccents(item.answer)) return { ok: false, kind: 'accent', hint: 'Presque ! Seul un accent ne va pas.' }
  const aux = data.verbs[st.aux]?.tenses['Présent'] ?? []
  const [first, ...rest] = w.split(' ')
  const tail = item.answer.split(' ').slice(1).join(' ')
  const p = aux.indexOf(first)
  const who = (i: number) => data.persons[i].split(' / ')[0]
  const what = st.aux === 'ir' ? 'ir au présent + infinitif (vou fazer)' : 'estar au présent + a + infinitif (estou a fazer)'
  if (p < 0) return { ok: false, kind: 'temps', hint: `Ici, à l’oral : ${what}.` }
  if (p !== item.person) return { ok: false, kind: 'personne', hint: `Bonne structure ! Mais « ${first} » va avec « ${who(p)} ». Il faut celle de « ${who(item.person)} ».` }
  if (rest.join(' ') !== tail) {
    if (st.link && rest[0] !== 'a') return { ok: false, kind: 'autre', hint: 'N’oublie pas le « a » avant l’infinitif : estou a fazer.' }
    return { ok: false, kind: 'autre', hint: 'Le verbe qui suit reste à l’infinitif (fazer, comer, levantar-me).' }
  }
  return { ok: false, kind: 'autre', hint: `Pas tout à fait : ${what}.` }
}
