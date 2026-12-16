// Fiches de révision : une image qui résume une règle ou une liste de verbes, à réciter hors de l'app.
// Le contenu vient de Sardi (Gemini gratuit, en JSON) ou des tableaux de conjugaison de l'app ;
// l'image elle-même est dessinée par l'app (ui/ficheDraw.ts) : texte exact, rien de payant.
import { isIrregularCell, personMarker, shortTense, type VerbData, type VerbEntry } from './verbs'
import type { VerbUnit } from './units'

/** Une forme portugaise ; la partie entre crochets est mise en couleur (« v[im] »). */
export type Marked = string

export type FicheBlock =
  | { t: 'note'; text: string }
  /** Tableau de conjugaison : une colonne de personnes, une ou plusieurs colonnes de formes. */
  | { t: 'conj'; heads: string[]; persons: string[]; forms: Marked[][]; irr?: boolean[][] }
  /** Liste en deux colonnes : un libellé gris, une forme en gras. */
  | { t: 'grid'; cells: { l: string; pt: Marked }[] }
  | { t: 'ex'; pt: string; fr: string }
  | { t: 'trap'; text: string }

export interface Fiche {
  id: string
  createdAt: number
  source: 'sardi' | 'verbes'
  kicker: string
  title: string
  sub?: string
  blocks: FicheBlock[]
}

export const FICHE_LIMITS = { title: 40, sub: 70, note: 160, rows: 8, cells: 16, ex: 2, trap: 120, cols: 3 }

/** Sépare une forme marquée en morceaux [texte, en couleur ?]. */
export function markedParts(s: Marked): [string, boolean][] {
  const out: [string, boolean][] = []
  const re = /\[([^\]]*)\]/g
  let last = 0
  let m: RegExpExecArray | null
  while ((m = re.exec(s))) {
    if (m.index > last) out.push([s.slice(last, m.index), false])
    if (m[1]) out.push([m[1], true])
    last = m.index + m[0].length
  }
  if (last < s.length) out.push([s.slice(last), false])
  return out
}

/** Le texte sans les crochets. */
export const plain = (s: Marked) => s.replace(/[[\]]/g, '')

const clip = (s: unknown, n: number): string => {
  const t = typeof s === 'string' ? s.replace(/\s+/g, ' ').replace(/\*\*/g, '').trim() : ''
  if (t.length <= n) return t
  const cut = t.slice(0, n - 1)
  const sp = cut.lastIndexOf(' ')
  return `${(sp > n * 0.6 ? cut.slice(0, sp) : cut).replace(/[,;:\s]+$/, '')}…`
}
// Les crochets ne doivent jamais rester ouverts.
const clipMarked = (s: unknown, n: number): Marked => {
  const t = clip(s, n)
  return (t.match(/\[/g)?.length ?? 0) === (t.match(/\]/g)?.length ?? 0) ? t : plain(t)
}
// Pas d'emoji dans l'app (règle du 08/12).
const noEmoji = (s: string) => s.replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, '').replace(/\s{2,}/g, ' ').trim()

export function newFicheId(now = Date.now()): string {
  return `${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`
}

/**
 * Lit la réponse JSON de Sardi et la transforme en fiche (longueurs plafonnées, rien d'inventé ici).
 * Renvoie null si la réponse est illisible ou vide.
 */
export function parseFicheJSON(raw: string, now = Date.now()): Fiche | null {
  let j: Record<string, unknown>
  try {
    const body = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '')
    const start = body.indexOf('{')
    const end = body.lastIndexOf('}')
    j = JSON.parse(body.slice(start, end + 1))
  } catch {
    return null
  }
  if (!j || typeof j !== 'object') return null
  const L = FICHE_LIMITS
  const title = noEmoji(clip(j.titre, L.title))
  if (!title) return null
  const blocks: FicheBlock[] = []
  const regle = noEmoji(clip(j.regle, L.note))
  if (regle) blocks.push({ t: 'note', text: regle })
  const rows = Array.isArray(j.tableau) ? j.tableau : []
  const tab = rows
    .map((r) => ({ l: clip((r as { l?: unknown })?.l, 22), pt: clipMarked((r as { pt?: unknown })?.pt, 30) }))
    .filter((r) => r.l && r.pt)
    .slice(0, L.rows)
  if (tab.length) blocks.push({ t: 'conj', heads: [], persons: tab.map((r) => r.l), forms: [tab.map((r) => r.pt)] })
  const list = Array.isArray(j.liste) ? j.liste : []
  const cells = list
    .map((r) => ({ l: clip((r as { l?: unknown })?.l, 24), pt: clipMarked((r as { pt?: unknown })?.pt, 26) }))
    .filter((r) => r.l && r.pt)
    .slice(0, L.cells)
  if (cells.length) blocks.push({ t: 'grid', cells })
  const exs = Array.isArray(j.exemples) ? j.exemples : []
  for (const e of exs.slice(0, L.ex)) {
    const pt = clip((e as { pt?: unknown })?.pt, 90)
    const fr = clip((e as { fr?: unknown })?.fr, 90)
    if (pt) blocks.push({ t: 'ex', pt, fr })
  }
  const trap = noEmoji(clip(j.piege, L.trap))
  if (trap) blocks.push({ t: 'trap', text: trap })
  if (!blocks.length) return null
  const sub = noEmoji(clip(j.sous_titre, L.sub))
  return { id: newFicheId(now), createdAt: now, source: 'sardi', kicker: 'Fiche de Sardi', title, ...(sub ? { sub } : {}), blocks }
}

/** Forme avec la marque de personne en couleur (falaste → fala[ste]). */
export function markPerson(form: string, person: number): Marked {
  const [head, mark] = personMarker(form, person)
  return mark ? `${head}[${mark}]` : form
}

const P = 'Passé (pretérito perfeito)'
/** Temps proposés pour les fiches de verbes (ceux de la carte de conjugaison). */
export const FICHE_TENSES = ['Présent', P, 'Imparfait']

function pronouns(data: VerbData): string[] {
  return data.sayPronouns ?? ['eu', 'tu', 'ele', 'nós', 'eles']
}

/** Fiche d'un verbe : ses trois temps de base côte à côte, irrégularités repérées. */
export function verbFiche(v: VerbEntry, data: VerbData, now = Date.now()): Fiche {
  const tenses = FICHE_TENSES.filter((t) => v.tenses[t]?.length)
  const blocks: FicheBlock[] = [
    {
      t: 'conj',
      heads: tenses.map(shortTense),
      persons: pronouns(data),
      forms: tenses.map((t) => v.tenses[t].map((f, p) => markPerson(f, p))),
      irr: tenses.map((t) => v.tenses[t].map((_, p) => isIrregularCell(v, t, p))),
    },
  ]
  const fam = v.family && data.families?.[v.family]
  if (fam) blocks.push({ t: 'note', text: clip(fam, 260) })
  return { id: newFicheId(now), createdAt: now, source: 'verbes', kicker: 'Fiche Verbes', title: v.inf, sub: v.fr, blocks }
}

/** Fiche d'une règle de la section Conjugaison (une unité) : la règle, puis 2 ou 3 verbes modèles. */
export function unitFiche(unit: VerbUnit, data: VerbData, now = Date.now()): Fiche {
  const blocks: FicheBlock[] = [{ t: 'note', text: clip(unit.rule, 260) }]
  const sample = (unit.verbs.length ? unit.verbs : ['falar', 'comer', 'abrir']).filter((inf) => data.verbs[inf]?.tenses[unit.tense]).slice(0, FICHE_LIMITS.cols)
  if (!data.structures?.[unit.tense] && sample.length)
    blocks.push({
      t: 'conj',
      heads: sample,
      persons: pronouns(data),
      forms: sample.map((inf) => data.verbs[inf].tenses[unit.tense].map((f, p) => markPerson(f, p))),
      irr: sample.map((inf) => data.verbs[inf].tenses[unit.tense].map((_, p) => isIrregularCell(data.verbs[inf], unit.tense, p))),
    })
  else if (unit.ex) blocks.push({ t: 'grid', cells: unit.ex.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 8).map((s) => ({ l: shortTense(unit.tense), pt: s })) })
  return { id: newFicheId(now), createdAt: now, source: 'verbes', kicker: 'Fiche Verbes', title: unit.name, sub: `${shortTense(unit.tense)}${unit.fr ? ` · ${clip(unit.fr, 50)}` : ''}`, blocks }
}

/**
 * Fiche d'une liste de verbes à un temps : « eu » et « ele » de chaque verbe (les deux formes qui
 * changent le plus), irréguliers d'abord. Les verbes déjà connus passent avant les autres.
 */
export function listFiche(tense: string, infs: string[], data: VerbData, now = Date.now()): Fiche | null {
  const vs = infs.map((i) => data.verbs[i]).filter((v): v is VerbEntry => !!v?.tenses[tense]?.[0])
  const irr = (v: VerbEntry) => [0, 1, 2, 3, 4].some((p) => isIrregularCell(v, tense, p))
  const chosen = [...vs.filter(irr), ...vs.filter((v) => !irr(v))].slice(0, FICHE_LIMITS.cells)
  if (!chosen.length) return null
  const nIrr = chosen.filter(irr).length
  const what = nIrr === chosen.length ? (chosen.length > 1 ? 'irréguliers' : 'irrégulier') : chosen.length > 1 ? 'verbes' : 'verbe'
  return {
    id: newFicheId(now),
    createdAt: now,
    source: 'verbes',
    kicker: 'Fiche Verbes',
    title: `${chosen.length} ${what}`,
    sub: `${shortTense(tense)} : eu · ele`,
    blocks: [{ t: 'grid', cells: chosen.map((v) => ({ l: v.inf, pt: `${v.tenses[tense][0]} · ${v.tenses[tense][2]}` })) }],
  }
}

/** Contexte donné à Sardi pour faire la fiche d'une de ses explications. */
export function ficheRequest(answer: string, question?: string, context?: string): string {
  return [
    context ? `Écran de l'élève : ${context.slice(0, 400)}` : '',
    question ? `Question de l'élève : ${question.slice(0, 500)}` : '',
    `Explication de Sardi à résumer en fiche :\n${answer.slice(0, 3000)}`,
  ]
    .filter(Boolean)
    .join('\n\n')
}

export const FICHE_PROMPT = `Tu fais une fiche de révision visuelle (une image à garder et à réciter) pour un élève francophone niveau A2 qui apprend le portugais du PORTUGAL (pt-PT, jamais brésilien).
On te donne une explication déjà faite. Résume-la en fiche, en ne gardant que l'essentiel à retenir. Pas de nouvelle notion.
Réponds UNIQUEMENT en JSON, avec ces clés (toutes facultatives sauf "titre") :
{
  "titre": "3 à 5 mots en français (ex. « Vir au passé »)",
  "sous_titre": "une précision courte (ex. « Pretérito perfeito, je suis venu »)",
  "regle": "la règle en UNE phrase courte, en français",
  "tableau": [{"l": "eu", "pt": "v[im]"}],
  "liste": [{"l": "ser / ir", "pt": "fui · foi"}],
  "exemples": [{"pt": "Eu vim a pé.", "fr": "Je suis venu à pied."}],
  "piege": "le piège classique en une ligne (ex. « veio (il est venu) ≠ viu (il a vu) »)"
}
Règles :
- "tableau" : une conjugaison (8 lignes max, personnes eu, tu, ele / ela / você, nós, eles / elas). Mets entre crochets la terminaison à retenir.
- "liste" : plusieurs mots ou verbes à apprendre (16 max), "l" = mot ou infinitif, "pt" = forme(s) à retenir.
- Choisis tableau OU liste selon ce qui aide le plus ; 1 ou 2 exemples maximum.
- Portugais européen exact (tu + 2e personne, estar a + infinitif, vocabulaire du Portugal). Vérifie chaque forme.
- Très peu de texte, aucun emoji, aucun markdown.`
