// Base de données locale (IndexedDB via Dexie). Survit à la fermeture de l'app.
import Dexie, { type Table } from 'dexie'
import type { CardRecord } from '../core/srs'
import type { Item } from '../core/types'

export interface AnswerLog {
  id?: number
  itemId: string
  at: Date
  exercise: string
  correct: boolean
  ms: number
  given?: string
}

export interface DayStat {
  /** AAAA-MM-JJ (heure locale) */
  day: string
  learned: number
  reviewed: number
  correct: number
  wrong: number
}

export interface KV {
  key: string
  value: unknown
}

export class AppDB extends Dexie {
  cards!: Table<CardRecord, string>
  logs!: Table<AnswerLog, number>
  days!: Table<DayStat, string>
  settings!: Table<KV, string>
  meta!: Table<KV, string>
  custom!: Table<Item, string>
  dialogues!: Table<{ id: string; completedAt: Date; score: number; best: number }, string>

  constructor(name = 'portugais-pt') {
    super(name)
    this.version(1).stores({
      cards: 'id, fsrs.due, learnedAt',
      logs: '++id, itemId, at',
      days: 'day',
      settings: 'key',
      meta: 'key',
      custom: 'id',
      dialogues: 'id',
    })
  }
}

export let db = new AppDB()

/** Pour les tests : utiliser une base isolée. */
export function useDatabase(name: string): AppDB {
  db = new AppDB(name)
  return db
}

/** Demande au navigateur de ne pas effacer les données (iOS l'accorde aux apps installées). */
export async function requestPersistence(): Promise<boolean> {
  try {
    if (navigator.storage?.persisted && (await navigator.storage.persisted())) return true
    return (await navigator.storage?.persist?.()) ?? false
  } catch {
    return false
  }
}
