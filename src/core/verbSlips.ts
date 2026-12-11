// Verbes mal conjugués dans une réponse dite au micro (« Réponds », Conversations).
//
// Sardi corrige la phrase et liste les verbes mal conjugués (mauvais temps, mauvaise personne,
// forme inventée). Chaque erreur est vérifiée ici contre nos tables (on ne croit pas l'IA sur
// parole) puis comptée comme une erreur sur ce verbe et ce temps dans la section Verbes : la forme
// revient en révision. Une erreur d'un autre type (vocabulaire, article, préposition) ne touche
// pas les verbes, et un autre temps correct qui répond aussi à la question n'est pas une erreur.
//
// Paliers : une erreur ne crée une carte que pour un temps déjà ouvert, ou un des temps que la
// leçon du jour introduit de toute façon (présent, passé, futur proche, imparfait). Une faute au
// subjonctif ou à l'impératif ne fait donc pas sauter de palier. Le verbe doit aussi être connu
// (appris comme mot), sauf si sa carte existe déjà : sinon la carte ne pourrait jamais revenir.
import { cardIdFor, openTenses, isVerbCardId } from './verbDrill'
import { KEY_CELLS } from './lessonVerbs'
import { type VerbData, type VerbEntry } from './verbs'
import type { CardRecord } from './srs'
import { stripAccents } from './text'

/** Ce que renvoie Sardi pour un verbe mal conjugué. */
export interface RawSlip {
  dit?: unknown
  correct?: unknown
  infinitif?: unknown
  temps?: unknown
  personne?: unknown
}

export type SlipKind = 'temps' | 'personne' | 'forme'

export interface VerbSlip {
  /** Forme dite (« fazi »). */
  said: string
  /** Forme juste dans cette phrase (« fiz »), tirée de nos tables. */
  fixed: string
  inf: string
  tense: string
  person: number
  kind: SlipKind
}

const PERSON_OF: Record<string, number> = {
  eu: 0,
  tu: 1,
  ele: 2,
  ela: 2,
  você: 2,
  nós: 3,
  eles: 4,
  elas: 4,
  vocês: 4,
}

const low = (s: string) => stripAccents(s.toLowerCase().trim().replace(/[.,!?;:«»"…]/g, ''))

/** Temps proposés à Sardi : ceux de nos tables, plus vou fazer / estou a fazer. */
export function slipTenses(data: VerbData): string[] {
  return [...data.tenses, ...Object.keys(data.structures ?? {})]
}

/** Forme d'une case : table du verbe, ou phrase pour les structures (vou fazer). */
function cell(v: VerbEntry, tense: string, person: number, data: VerbData): string | undefined {
  const t = v.tenses[tense]?.[person]
  if (t) return t
  const st = data.structures?.[tense]
  if (!st) return undefined
  const aux = data.verbs[st.aux]?.tenses['Présent']?.[person]
  return aux ? `${aux} ${st.link}${v.inf}` : undefined
}

/** Forme sans pronom accroché (levantei-me → levantei) ni pronom devant (me levanto). */
function core(form: string): string {
  return low(form)
    .replace(/^(me|te|se|nos) /, '')
    .replace(/-(me|te|se|nos)$/, '')
}

function kindOf(said: string, v: VerbEntry, tense: string, person: number, data: VerbData): SlipKind {
  const w = core(said)
  if (data.structures?.[tense]) {
    // vais fazer au lieu de vou fazer : l'auxiliaire porte la personne.
    for (let p = 0; p < 5; p++) if (p !== person && low(cell(v, tense, p, data) ?? '') === w) return 'personne'
    return 'forme'
  }
  for (const [t, forms] of Object.entries(v.tenses)) {
    if (t === 'Impératif') continue
    for (let p = 0; p < forms.length; p++) {
      if (!forms[p] || low(forms[p]) !== w) continue
      if (p === person && t !== tense) return 'temps'
      if (t === tense && p !== person) return 'personne'
    }
  }
  return Object.values(v.tenses).some((fs) => fs.some((f) => f && low(f) === w)) ? 'temps' : 'forme'
}

/**
 * Garde les erreurs que nos tables confirment : verbe connu de l'app, temps et personne valides,
 * forme dite différente de la forme juste. La forme juste vient toujours de nos tables.
 */
export function resolveSlips(raw: unknown, data: VerbData): VerbSlip[] {
  if (!Array.isArray(raw)) return []
  const out: VerbSlip[] = []
  for (const r of raw as RawSlip[]) {
    if (!r || typeof r !== 'object') continue
    const inf = typeof r.infinitif === 'string' ? r.infinitif.toLowerCase().trim().replace(/-se$/, '') : ''
    const said = typeof r.dit === 'string' ? r.dit.trim() : ''
    const tenseIn = typeof r.temps === 'string' ? r.temps.trim() : ''
    const personIn = typeof r.personne === 'string' ? r.personne.toLowerCase().trim().split(/[\s/]/)[0] : ''
    const v = data.verbs[inf] ?? data.verbs[`${inf}-se`]
    if (!v || !said) continue
    const tense = slipTenses(data).find((t) => low(t) === low(tenseIn)) ?? slipTenses(data).find((t) => low(t).startsWith(low(tenseIn)) && tenseIn.length >= 4)
    const person = PERSON_OF[personIn]
    if (!tense || person === undefined) continue
    const fixed = cell(v, tense, person, data)
    if (!fixed) continue
    // La forme dite est en fait la bonne (dictée sans accent, pronom accroché) : pas d'erreur.
    if (core(said) === core(fixed)) continue
    if (out.some((s) => s.inf === v.inf && s.tense === tense && s.person === person)) continue
    out.push({ said, fixed, inf: v.inf, tense, person, kind: kindOf(said, v, tense, person, data) })
  }
  return out
}

/** Temps où une erreur peut créer une carte : paliers ouverts + temps de la leçon du jour. */
export function slipTensesAllowed(data: VerbData, cards: Map<string, CardRecord>): Set<string> {
  return new Set([...openTenses(data, cards), ...KEY_CELLS.map(([t]) => t)])
}

/** La case peut revenir en exercice (même règle que le choix des formes de la section Verbes). */
function drillable(v: VerbEntry, tense: string, person: number, data: VerbData): boolean {
  if (v.phrases?.[tense]?.[person]) return true
  return !!v.tenses[tense]?.[person] && (data.practice ?? []).includes(tense)
}

export interface SlipCard {
  id: string
  slip: VerbSlip
}

/**
 * Cartes de verbes à compter fausses pour ces erreurs. Une carte existante l'est toujours ;
 * une nouvelle seulement si le temps est ouvert, le verbe connu et la case travaillable.
 */
export function slipCards(slips: VerbSlip[], data: VerbData, cards: Map<string, CardRecord>, known: Set<string>, skip: string[] = []): SlipCard[] {
  const allowed = slipTensesAllowed(data, cards)
  const out: SlipCard[] = []
  for (const s of slips) {
    const v = data.verbs[s.inf]
    if (!v) continue
    const { id } = cardIdFor(v, s.tense, s.person, data)
    if (!isVerbCardId(id) || skip.includes(id) || out.some((o) => o.id === id)) continue
    const exists = cards.has(id)
    if (!exists && !(allowed.has(s.tense) && known.has(s.inf) && drillable(v, s.tense, s.person, data))) continue
    out.push({ id, slip: s })
  }
  return out
}
