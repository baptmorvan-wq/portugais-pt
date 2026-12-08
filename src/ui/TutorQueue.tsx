// Questions posées au robot sans réseau : carte sur l'accueil, bouton d'envoi et liste des réponses.
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { getAiKey, openTutor } from '../platform/ai'
import {
  conversationMessages,
  deleteConversation,
  deleteQuestion,
  isSending,
  listQueue,
  markSeen,
  questionText,
  sendQueued,
  subscribeQueue,
  type QueueCounts,
  type QueuedQuestion,
  type SendProgress,
} from '../platform/tutorQueue'
import { Rich } from './Rich'
import { useOnline } from './useOnline'
import { Drawn } from './Drawn'

// ---------- Ouverture du panneau ----------
let panelOpen = false
const panelSubs = new Set<() => void>()
export function openQueuePanel() {
  panelOpen = true
  panelSubs.forEach((f) => f())
}
function closeQueuePanel() {
  panelOpen = false
  panelSubs.forEach((f) => f())
}
const subscribePanel = (f: () => void) => {
  panelSubs.add(f)
  return () => {
    panelSubs.delete(f)
  }
}

function useQueue(): QueuedQuestion[] | null {
  const [items, setItems] = useState<QueuedQuestion[] | null>(null)
  useEffect(() => {
    let alive = true
    const load = () =>
      listQueue()
        .then((l) => alive && setItems(l))
        .catch(() => alive && setItems([]))
    load()
    const off = subscribeQueue(load)
    return () => {
      alive = false
      off()
    }
  }, [])
  return items
}

function countsOf(items: QueuedQuestion[]): QueueCounts {
  return {
    pending: items.filter((q) => q.status !== 'answered').length,
    answered: items.filter((q) => q.status === 'answered').length,
    unseen: items.filter((q) => q.status === 'answered' && !q.seen).length,
  }
}

/** Envoi partagé entre la carte de l'accueil et le panneau. */
function useSender() {
  const [prog, setProg] = useState<SendProgress | null>(null)
  const [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(null)
  const send = async () => {
    const key = getAiKey()
    if (!key) {
      setMsg({ text: 'Il faut d’abord ta clé Gemini : touche Sardi en bas à droite pour l’ajouter.', err: true })
      return
    }
    setMsg(null)
    setProg({ done: 0, total: 1, step: 'Envoi…' })
    try {
      const r = await sendQueued(key, setProg)
      if (r.stoppedBy) setMsg({ text: `${r.answered ? `${r.answered} réponse(s) reçue(s). ` : ''}Envoi arrêté : ${r.stoppedBy} Les autres questions attendent.`, err: true })
      else setMsg({ text: r.answered ? `${r.answered} réponse(s) de Sardi.` : 'Rien à envoyer.' })
      openQueuePanel()
    } catch (e) {
      setMsg({ text: (e as Error).message, err: true })
    } finally {
      setProg(null)
    }
  }
  return { prog, msg, send, busy: !!prog || isSending() }
}

/** Petit titre lisible à partir du contexte enregistré (le mot ou l'écran). */
function contextTitle(context: string): string {
  // Fiche de mot : « Mot : « pôr » = « mettre » ».
  const word = /Mot : « ([^»]+) » = « ([^»]+) »/.exec(context)
  if (word) return `${word[1].trim()} · ${word[2].trim()}`
  const first = context.split('\n').find((l) => l.trim() && !/^Texte affiché/.test(l)) ?? ''
  const t = first.replace(/\.$/, '').trim()
  return t ? (t.length > 70 ? t.slice(0, 67) + '…' : t) : 'Question générale'
}

/** Carte de l'accueil : questions en attente et réponses à lire. */
export function QueueHomeCard() {
  const items = useQueue()
  const online = useOnline()
  const { prog, msg, send, busy } = useSender()
  if (!items) return null
  const c = countsOf(items)
  if (!c.pending && !c.unseen) return null
  return (
    <section className="card queue-card" aria-label="Questions à Sardi" style={{ marginTop: 16 }}>
      <div className="row spread" style={{ gap: 8 }}>
        <div>
          <b>Questions à Sardi</b>
          <div className="small muted">
            {c.pending > 0 && `${c.pending} en attente`}
            {c.pending > 0 && c.unseen > 0 && ' · '}
            {c.unseen > 0 && `${c.unseen} réponse${c.unseen > 1 ? 's' : ''} à lire`}
          </div>
        </div>
        {c.unseen > 0 && (
          <button className="btn ghost small" onClick={() => openQueuePanel()}>
            Lire
          </button>
        )}
      </div>
      {c.pending > 0 &&
        (online ? (
          <button className="btn block" style={{ marginTop: 10 }} disabled={busy} onClick={() => void send()}>
            {prog ? `${prog.step || 'Envoi…'} (${Math.min(prog.done + 1, prog.total)}/${prog.total})` : `Envoyer mes questions (${c.pending})`}
          </button>
        ) : (
          <div className="small muted" style={{ marginTop: 8 }}>
            <Drawn name="offline" className="ic" />Pas de réseau : le bouton « Envoyer » apparaîtra ici dès que tu seras connecté.
          </div>
        ))}
      {msg && <div className={`small ${msg.err ? 'notice err' : 'muted'}`} style={{ marginTop: 8 }}>{msg.text}</div>}
    </section>
  )
}

/** Bandeau dans le robot (en ligne) quand des questions attendent. */
export function QueueStrip() {
  const items = useQueue()
  const { prog, send, busy } = useSender()
  if (!items) return null
  const c = countsOf(items)
  if (!c.pending && !c.unseen) return null
  return (
    <div className="queue-strip small">
      <span>
        {c.pending > 0 ? `${c.pending} question(s) gardée(s) hors ligne` : `${c.unseen} réponse(s) à lire`}
      </span>
      {c.pending > 0 ? (
        <button className="btn small" disabled={busy} onClick={() => void send()}>
          {prog ? 'Envoi…' : 'Envoyer la file'}
        </button>
      ) : (
        <button className="btn ghost small" onClick={() => openQueuePanel()}>
          Lire
        </button>
      )}
    </div>
  )
}

function VoiceClip({ q }: { q: QueuedQuestion }) {
  const url = useMemo(() => {
    if (!q.audio) return null
    try {
      const bin = atob(q.audio)
      const bytes = new Uint8Array(bin.length)
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
      return URL.createObjectURL(new Blob([bytes], { type: q.audioType || 'audio/mp4' }))
    } catch {
      return null
    }
  }, [q.audio, q.audioType])
  useEffect(() => () => {
    if (url) URL.revokeObjectURL(url)
  }, [url])
  if (!url) return null
  return <audio className="queue-audio" controls preload="none" src={url} aria-label="Réécouter ma question" />
}

/** Panneau : toutes les questions gardées, groupées par conversation, avec les réponses. */
export function QueuePanel() {
  const open = useSyncExternalStore(subscribePanel, () => panelOpen)
  const items = useQueue()
  const online = useOnline()
  const { prog, msg, send, busy } = useSender()
  useEffect(() => {
    if (open && items?.some((q) => q.status === 'answered' && !q.seen)) void markSeen()
  }, [open, items])
  if (!open || !items) return null
  const c = countsOf(items)
  const convs = new Map<string, QueuedQuestion[]>()
  for (const q of items) convs.set(q.conv, [...(convs.get(q.conv) ?? []), q])
  const groups = [...convs.values()].reverse()
  return (
    <div className="tutor-backdrop" onClick={closeQueuePanel}>
      <div className="tutor-sheet" role="dialog" aria-label="Mes questions à Sardi" onClick={(e) => e.stopPropagation()}>
        <div className="row spread">
          <b>Mes questions à Sardi</b>
          <button className="icon-btn" onClick={closeQueuePanel} aria-label="Fermer">
            <Drawn name="close" />
          </button>
        </div>
        {c.pending > 0 && (
          <div style={{ marginTop: 8 }}>
            {online ? (
              <button className="btn block" disabled={busy} onClick={() => void send()}>
                {prog ? `${prog.step || 'Envoi…'} (${Math.min(prog.done + 1, prog.total)}/${prog.total})` : `Envoyer mes questions (${c.pending})`}
              </button>
            ) : (
              <div className="notice info small"><Drawn name="offline" className="ic" />Pas de réseau : {c.pending} question(s) attendent. Reviens ici dès que tu es connecté.</div>
            )}
          </div>
        )}
        {msg && <div className={`small ${msg.err ? 'notice err' : 'muted'}`} style={{ marginTop: 8 }}>{msg.text}</div>}
        <div className="tutor-msgs">
          {groups.length === 0 && <div className="small muted">Aucune question gardée. Sans réseau, pose tes questions à Sardi : elles arrivent ici.</div>}
          {groups.map((g) => {
            const done = g.every((q) => q.status === 'answered')
            return (
              <div key={g[0].conv} className="queue-conv">
                <div className="row spread" style={{ gap: 8 }}>
                  <div className="small" style={{ fontWeight: 800 }}>
                    {contextTitle(g[0].context)}
                  </div>
                  <span className="small muted">{g[0].createdAt.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}</span>
                </div>
                {g.map((q) => (
                  <div key={q.id} className="stack" style={{ gap: 6 }}>
                    <div className="tutor-msg user">
                      {questionText(q) || (q.audio ? 'Question vocale' : '')}
                      {q.audio && <VoiceClip q={q} />}
                    </div>
                    {q.status === 'answered' && q.answer ? (
                      <div className="tutor-msg model">
                        <Rich text={q.answer} />
                      </div>
                    ) : (
                      <div className="small muted">
                        {q.status === 'failed' ? <><Drawn name="ko" className="ic" />{q.error ?? 'Échec'}</> : <><Drawn name="hourglass" className="ic" />En attente{q.error ? ` (${q.error})` : ''}</>}{' '}
                        <button className="link-btn" onClick={() => void deleteQuestion(q.id!)}>
                          Supprimer
                        </button>
                      </div>
                    )}
                  </div>
                ))}
                <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                  {done && online && (
                    <button
                      className="btn ghost small"
                      onClick={() => {
                        closeQueuePanel()
                        openTutor(g[0].context, conversationMessages(g))
                      }}
                    >
                      Continuer avec Sardi
                    </button>
                  )}
                  {done && (
                    <button className="btn ghost small" onClick={() => void deleteConversation(g[0].conv)}>
                      Effacer
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

