// File d'attente du robot : sans réseau, les questions (écrites ou dictées) sont gardées sur
// le téléphone. De retour en ligne, « Envoyer mes questions » les transcrit si besoin, les
// envoie à Gemini une par une et range les réponses, à lire quand on veut.
import { db, type QueuedQuestion } from '../data/db'
import { askTutor, isNetworkError, transcribeAudio, type ChatMsg } from './ai'
import { collectQuestion } from './collecte'

export type { QueuedQuestion }

const subs = new Set<() => void>()
const emit = () => subs.forEach((f) => f())
export function subscribeQueue(f: () => void) {
  subs.add(f)
  return () => {
    subs.delete(f)
  }
}

export async function enqueueQuestion(q: Omit<QueuedQuestion, 'id' | 'status' | 'createdAt'>): Promise<number> {
  const id = await db.tutorQueue.add({ ...q, createdAt: new Date(), status: 'pending' })
  emit()
  return id
}

export async function listQueue(): Promise<QueuedQuestion[]> {
  return db.tutorQueue.orderBy('id').toArray()
}

export interface QueueCounts {
  pending: number
  unseen: number
  answered: number
}

export async function queueCounts(): Promise<QueueCounts> {
  const all = await db.tutorQueue.toArray()
  return {
    pending: all.filter((q) => q.status !== 'answered').length,
    answered: all.filter((q) => q.status === 'answered').length,
    unseen: all.filter((q) => q.status === 'answered' && !q.seen).length,
  }
}

export async function markSeen(): Promise<void> {
  await db.tutorQueue.where('status').equals('answered').modify({ seen: true })
  emit()
}

export async function deleteConversation(conv: string): Promise<void> {
  await db.tutorQueue.where('conv').equals(conv).delete()
  emit()
}

export async function deleteQuestion(id: number): Promise<void> {
  await db.tutorQueue.delete(id)
  emit()
}

/** Texte de la question tel qu'il est envoyé au robot. */
export function questionText(q: QueuedQuestion): string {
  return [q.text.trim(), (q.transcript ?? '').trim()].filter(Boolean).join(' ')
}

/** Conversation complète (questions + réponses) pour la reprendre dans le robot. */
export function conversationMessages(items: QueuedQuestion[]): ChatMsg[] {
  const out: ChatMsg[] = [...(items[0]?.history ?? [])]
  for (const q of items) {
    const t = questionText(q)
    if (t) out.push({ role: 'user', text: t })
    if (q.answer) out.push({ role: 'model', text: q.answer })
  }
  return out
}

export interface SendProgress {
  done: number
  total: number
  /** Ce qui se passe : « transcription », « réponse »… */
  step: string
}

let sending: Promise<SendResult> | null = null

export interface SendResult {
  answered: number
  failed: number
  /** Erreur qui a arrêté l'envoi (réseau perdu, quota…) : les questions restantes attendent. */
  stoppedBy?: string
}

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Envoie toutes les questions en attente, dans l'ordre. Un seul envoi à la fois. */
export function sendQueued(key: string, onProgress: (p: SendProgress) => void = () => undefined): Promise<SendResult> {
  if (!sending)
    sending = run(key, onProgress).finally(() => {
      sending = null
      emit()
    })
  return sending
}

async function run(key: string, onProgress: (p: SendProgress) => void): Promise<SendResult> {
  const todo = (await listQueue()).filter((q) => q.status !== 'answered')
  const res: SendResult = { answered: 0, failed: 0 }
  for (let i = 0; i < todo.length; i++) {
    const q = (await db.tutorQueue.get(todo[i].id!)) ?? todo[i]
    try {
      if (q.audio && q.transcript === undefined) {
        onProgress({ done: i, total: todo.length, step: 'Sardi écoute ta question vocale…' })
        q.transcript = await transcribeAudio(key, q.audio, q.audioType ?? 'audio/mp4', q.context)
        await db.tutorQueue.update(q.id!, { transcript: q.transcript })
        // Question vocale gardée hors ligne : son texte n'est connu qu'ici (le texte écrit, lui, est déjà noté).
        collectQuestion(q.transcript, q.context, 'vocal')
      }
      const text = questionText(q)
      if (!text) {
        await db.tutorQueue.update(q.id!, { status: 'failed', error: 'Je n’ai rien entendu dans l’enregistrement.' })
        res.failed++
        emit()
        continue
      }
      onProgress({ done: i, total: todo.length, step: 'Sardi répond…' })
      // Les questions précédentes de la même conversation (et leurs réponses) servent de contexte.
      const before = (await listQueue()).filter((x) => x.conv === q.conv && x.id! < q.id!)
      const history: ChatMsg[] = [...(before.length ? conversationMessages(before) : q.history), { role: 'user', text }]
      const answer = await askTutor(key, q.context, history)
      await db.tutorQueue.update(q.id!, { status: 'answered', answer, answeredAt: new Date(), seen: false, error: undefined })
      res.answered++
      emit()
      // Version gratuite de Gemini : quelques requêtes par minute, on laisse respirer.
      if (i < todo.length - 1) await pause(1200)
    } catch (e) {
      const msg = isNetworkError(e) ? 'Pas de réseau pour l’instant.' : e instanceof Error ? e.message : String(e)
      await db.tutorQueue.update(q.id!, { error: msg })
      emit()
      // Réseau perdu, quota, clé : on s'arrête, les questions restantes attendent.
      res.stoppedBy = msg
      break
    }
  }
  onProgress({ done: todo.length, total: todo.length, step: '' })
  return res
}

export function isSending(): boolean {
  return !!sending
}
