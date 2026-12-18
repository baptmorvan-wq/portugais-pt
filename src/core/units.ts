// Branche Conjugaison : les unités (un temps × un groupe régulier ou une famille d'irréguliers),
// leur ouverture, et l'état de chaque case de la grille verbes × temps.
// Données : content/unites_verbes.py (rapport « Branche Conjugaison et verbes irréguliers », 15/12).
import { isIrregularCell, type VerbData, type VerbEntry } from './verbs'
import type { CardRecord } from './srs'

export type UnitCell = [string, number]
export interface VerbUnit {
  id: string
  tense: string
  /** Possède toutes les cartes « motif » (et structures) de son temps. */
  reg?: boolean
  /** Possède les cases irrégulières de ces verbes, à ce temps. */
  verbs: string[]
  name: string
  ex: string
  /** Paires à écouter : deux cases [verbe, personne] ou deux textes. */
  pairs: [UnitCell | string, UnitCell | string][]
  /** « Qu'est-ce qui change ? » : la bonne réponse d'abord. */
  ask?: string[]
  rule: string
  fr?: string
  build: UnitCell[]
  later?: boolean
}

export const REG_GROUPS = ['-ar', '-er', '-ir']

function units(data: VerbData): VerbUnit[] {
  return (data as VerbData & { units?: VerbUnit[] }).units ?? []
}
export function allUnits(data: VerbData): VerbUnit[] {
  return units(data)
}

/** Unité qui possède une carte de verbe (vb:, vp:, vs:). */
export function unitOfCard(id: string, data: VerbData): VerbUnit | undefined {
  const us = units(data)
  const s = /^vs:([^:]+):/.exec(id)
  if (s) {
    const tense = Object.entries(data.structures ?? {}).find(([, x]) => x.key === s[1])?.[0]
    return us.find((u) => u.tense === tense)
  }
  const m = /^(v[bp]):([^:]+):(\d+):/.exec(id)
  if (!m) return undefined
  const tense = data.tenses[Number(m[3])]
  if (m[1] === 'vb') {
    const own = us.find((u) => u.tense === tense && u.verbs.includes(m[2]))
    if (own) return own
  }
  return us.find((u) => u.tense === tense && u.reg)
}

/** Unités ouvertes : la première toujours, puis toute unité dont une carte existe. */
export function openUnits(data: VerbData, cards: Map<string, CardRecord>): Set<string> {
  const us = units(data)
  const open = new Set<string>(us.length ? [us[0].id] : [])
  for (const id of cards.keys()) {
    const u = unitOfCard(id, data)
    if (u) open.add(u.id)
  }
  return open
}

/** Une carte peut-elle être travaillée (son unité est ouverte) ? */
export function cardAllowed(id: string, data: VerbData, open: Set<string>): boolean {
  const u = unitOfCard(id, data)
  return !u || open.has(u.id)
}

/** Cartes que possède une unité (celles qui peuvent exister). */
export function unitCardIds(u: VerbUnit, data: VerbData): string[] {
  const t = data.tenses.indexOf(u.tense)
  const st = data.structures?.[u.tense]
  const ids: string[] = []
  if (st) for (let p = 0; p < 5; p++) ids.push(`vs:${st.key}:${p}`)
  else if (u.reg) for (const g of REG_GROUPS) for (let p = 0; p < 5; p++) ids.push(`vp:${g}:${t}:${p}`)
  for (const inf of u.verbs) {
    const v = data.verbs[inf]
    if (v) for (let p = 0; p < 5; p++) if (isIrregularCell(v, u.tense, p)) ids.push(`vb:${inf}:${t}:${p}`)
  }
  return ids
}

export type CellState = 'vide' | 'ouvert' | 'acquis' | 'solide'

/**
 * Acquis : juste sur deux jours différents, et la dernière bonne réponse rapide (≤ 3 s à l'oral).
 * Juste mais lent reste « ouvert » : c'est la vitesse qui montre l'automatisme.
 * Solide : acquis et retenu pour 3 semaines (FSRS). Une erreur fait redescendre.
 * Cartes d'avant la livraison 3 (sans jours ni vitesse) : réussies deux fois, la dernière juste.
 */
export function cardState(c: CardRecord | undefined): CellState {
  if (!c) return 'vide'
  if (c.lastCorrect === false) return 'ouvert'
  const acquired = c.okDays ? c.okDays.length >= 2 && !!c.fast : c.correct >= 2
  if (!acquired) return 'ouvert'
  return c.fsrs.stability >= 21 ? 'solide' : 'acquis'
}

/** Toutes les formes déjà travaillées de ce groupe ont été dites vite la dernière fois. */
export function groupFast(ids: string[], cards: Map<string, CardRecord>): boolean {
  const have = ids.map((id) => cards.get(id)).filter((c): c is CardRecord => !!c)
  return have.length > 0 && have.every((c) => c.fast && c.lastCorrect !== false)
}

const RANK: CellState[] = ['vide', 'ouvert', 'acquis', 'solide']

/** État d'un groupe de cartes : vide si aucune n'existe, sinon le moins avancé des cartes. */
export function groupState(ids: string[], cards: Map<string, CardRecord>): CellState {
  if (!ids.some((id) => cards.has(id))) return 'vide'
  let min = 3
  for (const id of ids) min = Math.min(min, RANK.indexOf(cardState(cards.get(id))))
  return RANK[Math.max(min, 1)]
}

/** Cartes d'une case de la grille : les formes irrégulières du verbe, sinon le motif de son groupe. */
export function cellCardIds(v: VerbEntry, tense: string, data: VerbData): string[] {
  const t = data.tenses.indexOf(tense)
  const irr = [0, 1, 2, 3, 4].filter((p) => isIrregularCell(v, tense, p))
  if (irr.length) return irr.map((p) => `vb:${v.inf}:${t}:${p}`)
  return REG_GROUPS.includes(v.group) ? [0, 1, 2, 3, 4].map((p) => `vp:${v.group}:${t}:${p}`) : []
}

/** Part des cartes d'une unité déjà acquises (parmi celles qui existent). */
export function unitProgress(u: VerbUnit, data: VerbData, cards: Map<string, CardRecord>): { seen: number; acquired: number } {
  let seen = 0
  let acquired = 0
  for (const id of unitCardIds(u, data)) {
    const c = cards.get(id)
    if (!c) continue
    seen++
    if (cardState(c) === 'acquis' || cardState(c) === 'solide') acquired++
  }
  return { seen, acquired }
}

export interface NextUnit {
  unit: VerbUnit
  /** Conseillé : l'unité d'avant est assez acquise (sinon on peut l'ouvrir quand même). */
  ready: boolean
}

/** La prochaine unité à découvrir, dans l'ordre (les unités « plus tard » ne sont pas proposées). */
export function nextUnit(data: VerbData, cards: Map<string, CardRecord>, now = new Date()): NextUnit | null {
  const us = units(data)
  const open = openUnits(data, cards)
  const i = us.findIndex((u) => !u.later && !open.has(u.id))
  if (i < 0) return null
  const prev = [...us.slice(0, i)].reverse().find((u) => open.has(u.id))
  if (!prev) return { unit: us[i], ready: true }
  const { seen, acquired } = unitProgress(prev, data, cards)
  // Maîtrisée : 80 % de ses formes acquises (justes et rapides). Sinon, au bout de 7 jours quand même.
  const since = unitOpenedAt(prev, data, cards)
  const week = since !== null && now.getTime() - since >= 7 * 864e5
  return { unit: us[i], ready: (seen >= 3 && acquired / seen >= MASTERED) || week }
}

/** Part des formes acquises pour qu'une unité compte comme maîtrisée. */
export const MASTERED = 0.8

/** Date d'ouverture d'une unité : sa première carte. */
export function unitOpenedAt(u: VerbUnit, data: VerbData, cards: Map<string, CardRecord>): number | null {
  let min: number | null = null
  for (const id of unitCardIds(u, data)) {
    const c = cards.get(id)
    if (!c) continue
    const t = new Date(c.introducedAt).getTime()
    if (min === null || t < min) min = t
  }
  return min
}

export type TrapCell = [string, string, number]

/** Paires pièges prêtes : chaque forme déjà réussie seule au moins une fois. */
export function readyTraps(data: VerbData, cards: Map<string, CardRecord>): [TrapCell, TrapCell][] {
  const traps = (data as VerbData & { traps?: [TrapCell, TrapCell][] }).traps ?? []
  const ok = ([inf, t, p]: TrapCell) => {
    const v = data.verbs[inf]
    if (!v) return false
    const { id } = cellCard(v, t, p, data)
    return (cards.get(id)?.correct ?? 0) > 0
  }
  return traps.filter(([a, b]) => ok(a) && ok(b))
}

/** Identifiant de carte d'une case (même règle que la section Verbes). */
function cellCard(v: VerbEntry, tense: string, person: number, data: VerbData): { id: string } {
  const t = data.tenses.indexOf(tense)
  if (isIrregularCell(v, tense, person)) return { id: `vb:${v.inf}:${t}:${person}` }
  return { id: `vp:${v.group}:${t}:${person}` }
}

/** Tous les verbes des unités ouvertes (les irréguliers de la branche, même pas encore appris comme mots). */
export function unitVerbs(data: VerbData, open: Set<string>): string[] {
  return [...new Set(units(data).filter((u) => open.has(u.id)).flatMap((u) => u.verbs))]
}

export interface GridGroup {
  name: string
  verbs: string[]
}

/** Lignes de la grille, rangées par famille : d'abord celle du passé (fiz, disse…), sinon celle du présent. */
export function gridGroups(data: VerbData): GridGroup[] {
  const us = units(data).filter((u) => !u.later && !data.structures?.[u.tense])
  const PS = 'Passé (pretérito perfeito)'
  const placed = new Set<string>()
  const groups: GridGroup[] = []
  const order = [...us.filter((u) => u.tense === PS), ...us.filter((u) => u.tense !== PS)]
  for (const u of order) {
    const vs = u.verbs.filter((v) => data.verbs[v] && !placed.has(v))
    if (!vs.length) continue
    vs.forEach((v) => placed.add(v))
    groups.push({ name: u.name, verbs: vs })
  }
  return groups
}

/** Unités dont la règle a déjà été montrée (Découvrir, dans l'onglet ou en fin de leçon). */
export const UNITS_SEEN_KEY = 'fala.unitsSeen'

export function seenUnits(): Set<string> {
  try {
    const v = JSON.parse(localStorage.getItem(UNITS_SEEN_KEY) ?? '[]')
    return new Set(Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [])
  } catch {
    return new Set()
  }
}

export function markUnitSeen(id: string): void {
  const s = seenUnits()
  if (s.has(id)) return
  s.add(id)
  localStorage.setItem(UNITS_SEEN_KEY, JSON.stringify([...s]))
}

/**
 * Règle à faire découvrir en fin de leçon (18/12) : on apprend les verbes sans passer par l'onglet.
 * D'abord une unité déjà ouverte par les leçons (une forme y a été posée) sans que sa règle ait été
 * montrée, sauf si elle est déjà maîtrisée ; sinon la suivante, quand la précédente est assez acquise.
 */
export function discoverTarget(data: VerbData, cards: Map<string, CardRecord>, seen: Set<string>, now = new Date()): VerbUnit | null {
  const open = openUnits(data, cards)
  for (const u of units(data)) {
    if (u.later || seen.has(u.id) || !open.has(u.id)) continue
    const { seen: n, acquired } = unitProgress(u, data, cards)
    if (n >= 3 && acquired / n >= MASTERED) continue
    return u
  }
  const next = nextUnit(data, cards, now)
  return next?.ready && !seen.has(next.unit.id) ? next.unit : null
}
