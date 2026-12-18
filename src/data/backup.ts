// Export / import : sauvegarde complète (JSON) et vocabulaire (CSV).
import { db } from './db'
import type { Catalog } from './catalog'
import { MASTERY_LABEL, type CardRecord } from '../core/srs'
import { dayKey, getProgress } from './repo'
import { effectiveDue } from '../core/memory'
import type { Item } from '../core/types'

const FORMAT = 'portugais-pt-backup'

export async function exportJSON(): Promise<string> {
  const data = {
    format: FORMAT,
    version: 1,
    exportedAt: new Date().toISOString(),
    cards: await db.cards.toArray(),
    logs: await db.logs.toArray(),
    reviews: await db.reviews.toArray(),
    days: await db.days.toArray(),
    settings: await db.settings.toArray(),
    custom: await db.custom.toArray(),
    dialogues: await db.dialogues.toArray(),
    // Astuces de Sardi : chacune a coûté un appel à l'IA, on les garde.
    // Et les fiches de révision (« Mes fiches »), et les histoires du jour déjà lues.
    mnemos: (await db.meta.toArray()).filter((r) => r.key.startsWith('mnemo:') || r.key.startsWith('fiche:') || r.key.startsWith('story:read:') || r.key.startsWith('story:gen:') || r.key.startsWith('niveau:')),
  }
  return JSON.stringify(data)
}

const DATE_KEYS = new Set(['due', 'last_review', 'introducedAt', 'learnedAt', 'lastSeen', 'at', 'completedAt'])

function reviveDates<T>(v: T): T {
  return JSON.parse(JSON.stringify(v), (k, val) =>
    DATE_KEYS.has(k) && typeof val === 'string' ? new Date(val) : val,
  ) as T
}

export interface ImportSummary {
  cards: number
  custom: number
}

/** Remplace toute la progression par celle du fichier. */
export async function importJSON(text: string): Promise<ImportSummary> {
  let data: Record<string, unknown>
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error('Le fichier n’est pas un JSON valide.')
  }
  if (data.format !== FORMAT || !Array.isArray(data.cards)) {
    throw new Error('Ce fichier n’est pas une sauvegarde de l’app.')
  }
  const d = reviveDates(data) as unknown as {
    cards: CardRecord[]
    logs: never[]
    reviews?: never[]
    days: never[]
    settings: never[]
    custom: Item[]
    dialogues: never[]
    mnemos?: { key: string; value: unknown }[]
  }
  await db.transaction('rw', [db.cards, db.logs, db.reviews, db.days, db.settings, db.custom, db.dialogues, db.meta], async () => {
    await Promise.all([db.cards.clear(), db.logs.clear(), db.reviews.clear(), db.days.clear(), db.custom.clear(), db.dialogues.clear(), db.meta.clear()])
    await db.cards.bulkPut(d.cards)
    await db.logs.bulkPut(d.logs ?? [])
    await db.reviews.bulkPut(d.reviews ?? [])
    await db.days.bulkPut(d.days ?? [])
    if (d.settings?.length) await db.settings.bulkPut(d.settings)
    await db.custom.bulkPut(d.custom ?? [])
    await db.dialogues.bulkPut(d.dialogues ?? [])
    await db.meta.bulkPut((d.mnemos ?? []).filter((r) => typeof r?.key === 'string' && (r.key.startsWith('mnemo:') || r.key.startsWith('fiche:') || r.key.startsWith('story:read:') || r.key.startsWith('story:gen:') || r.key.startsWith('niveau:'))))
  })
  return { cards: d.cards.length, custom: (d.custom ?? []).length }
}

function csvCell(v: unknown): string {
  const s = v === undefined || v === null ? '' : String(v)
  return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export async function exportCSV(catalog: Catalog): Promise<string> {
  const { cards, memory } = await getProgress()
  const header = ['id', 'francais', 'portugais', 'exemple_pt', 'exemple_fr', 'niveau', 'themes', 'statut', 'reussites', 'erreurs', 'prochaine_revision']
  const rows = catalog.items
    .filter((it) => cards.get(it.id)?.learnedAt)
    .map((it) => {
      const c = cards.get(it.id)!
      return [
        it.id,
        it.fr,
        it.pt,
        it.ex.pt,
        it.ex.fr,
        it.level,
        it.themes.join(', '),
        MASTERY_LABEL[memory.get(c.id)?.level ?? 'court'],
        c.correct,
        c.wrong,
        dayKey(effectiveDue(c.fsrs.due, memory.get(c.id))),
      ]
    })
  return '﻿' + [header, ...rows].map((r) => r.map(csvCell).join(';')).join('\n')
}

export function parseCSV(text: string): string[][] {
  const src = text.replace(/^﻿/, '')
  const firstLine = src.split('\n')[0] ?? ''
  const sep = (firstLine.match(/;/g)?.length ?? 0) >= (firstLine.match(/,/g)?.length ?? 0) ? ';' : (firstLine.includes('\t') ? '\t' : ',')
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') {
        cell += '"'
        i++
      } else if (ch === '"') quoted = false
      else cell += ch
    } else if (ch === '"') quoted = true
    else if (ch === sep) {
      row.push(cell)
      cell = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++
      row.push(cell)
      if (row.some((c) => c.trim())) rows.push(row)
      row = []
      cell = ''
    } else cell += ch
  }
  row.push(cell)
  if (row.some((c) => c.trim())) rows.push(row)
  return rows
}

function slug(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

/**
 * Importe des mots personnels. Colonnes reconnues (en-tête obligatoire) :
 * francais ; portugais ; exemple_pt ; exemple_fr ; themes ; niveau
 */
export async function importCustomCSV(text: string, catalog: Catalog): Promise<number> {
  const rows = parseCSV(text)
  if (rows.length < 2) throw new Error('Le fichier est vide ou n’a pas d’en-tête.')
  const head = rows[0].map((h) => slug(h))
  const col = (names: string[]) => head.findIndex((h) => names.includes(h))
  const iFr = col(['francais', 'fr', 'french'])
  const iPt = col(['portugais', 'pt', 'portugues', 'portuguese'])
  if (iFr < 0 || iPt < 0) throw new Error('Il faut au moins les colonnes « francais » et « portugais ».')
  const iExPt = col(['exemple-pt', 'exemple_pt', 'exemplept'])
  const iExFr = col(['exemple-fr', 'exemple_fr', 'exemplefr'])
  const iTh = col(['themes', 'theme'])
  const iLv = col(['niveau', 'level'])
  const existingPt = new Set(catalog.items.map((i) => i.pt.toLowerCase()))
  const items: Item[] = []
  for (const r of rows.slice(1)) {
    const fr = r[iFr]?.trim()
    const pt = r[iPt]?.trim()
    if (!fr || !pt || existingPt.has(pt.toLowerCase())) continue
    const lv = (r[iLv] ?? '').trim().toUpperCase()
    items.push({
      id: 'perso.' + slug(pt),
      fr,
      pt,
      kind: pt.includes(' ') ? 'expression' : 'mot',
      rank: 5000 + items.length,
      level: (['A1', 'A2', 'B1', 'B2'].includes(lv) ? lv : 'A2') as Item['level'],
      themes: ['mes mots', ...((r[iTh] ?? '').split(',').map((t) => t.trim()).filter(Boolean))],
      ex: { pt: r[iExPt]?.trim() || pt, fr: r[iExFr]?.trim() || fr },
      custom: true,
    })
  }
  await db.custom.bulkPut(items)
  return items.length
}
