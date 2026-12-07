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
  /** Réponse donnée pendant une leçon d'entraînement libre. */
  practice?: boolean
  /** Temps verbal (section Verbes). */
  tense?: string
}

/**
 * Note donnée au moteur FSRS (une ligne chaque fois que le planning d'un mot change).
 * Sert plus tard à ajuster FSRS à la mémoire de l'utilisateur (optimiseur).
 */
export interface ReviewLog {
  id?: number
  itemId: string
  at: Date
  /** 1 À revoir, 2 Difficile, 3 Correct, 4 Facile. */
  rating: number
  /** État FSRS avant la note : 0 nouveau, 1 apprentissage, 2 révision, 3 réapprentissage. */
  state: number
}

export interface DayStat {
  /** AAAA-MM-JJ (heure locale) */
  day: string
  learned: number
  reviewed: number
  correct: number
  wrong: number
  /** Mots retravaillés en leçon d'entraînement libre. */
  practiced?: number
  /** Leçons d'entraînement terminées. */
  lessons?: number
  /** Mots déjà connus confirmés par un rappel (comptés aussi dans `learned`). */
  known?: number
}

export interface KV {
  key: string
  value: unknown
}

/** Question au robot posée sans réseau : envoyée plus tard, quand on touche « Envoyer ». */
export interface QueuedQuestion {
  id?: number
  /** Une conversation = une ouverture du robot sur un écran donné. */
  conv: string
  createdAt: Date
  /** Ce que l'élève avait à l'écran. */
  context: string
  /** Messages déjà échangés (en ligne) avant cette question. */
  history: { role: 'user' | 'model'; text: string }[]
  /** Question écrite (peut être vide pour une question seulement vocale). */
  text: string
  /** Question dictée : audio en base64, transcrit par Gemini au moment de l'envoi. */
  audio?: string
  audioType?: string
  seconds?: number
  transcript?: string
  status: 'pending' | 'answered' | 'failed'
  answer?: string
  error?: string
  answeredAt?: Date
  /** Réponse déjà lue. */
  seen?: boolean
}

export class AppDB extends Dexie {
  cards!: Table<CardRecord, string>
  logs!: Table<AnswerLog, number>
  days!: Table<DayStat, string>
  settings!: Table<KV, string>
  meta!: Table<KV, string>
  custom!: Table<Item, string>
  dialogues!: Table<{ id: string; completedAt: Date; score: number; best: number }, string>
  tutorQueue!: Table<QueuedQuestion, number>
  reviews!: Table<ReviewLog, number>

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
    // Version 2 : file d'attente des questions au robot (hors ligne).
    this.version(2).stores({ tutorQueue: '++id, status, conv' })
    // Version 3 : journal des notes FSRS (pour ajuster le moteur plus tard).
    this.version(3).stores({ reviews: '++id, itemId, at' })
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
