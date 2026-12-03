import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { askTutor, closeTutor, getAiKey, getTutorState, lastWorkingModel, openTutor, setAiKey, subscribeTutor, transcribeAudio, type ChatMsg } from '../platform/ai'
import { recorderSupported, startDictation, type Dictation } from '../platform/recorder'
import { IconMic } from './icons'

/** Petit bouton robot à placer à côté d'un mot, d'une phrase ou d'un exercice. */
export function TutorButton({ context, label }: { context: string; label?: string }) {
  return (
    <button type="button" className="tutor-btn" onClick={() => openTutor(context)} aria-label="Poser une question au robot">
      <span aria-hidden>🤖</span>
      {label && <span>{label}</span>}
    </button>
  )
}

/** Mise en forme minimale : **gras** et retours à la ligne. */
function Rich({ text }: { text: string }) {
  return (
    <>
      {text.split('\n').map((line, i) => (
        <p key={i} style={{ margin: '0 0 6px' }}>
          {line
            .replace(/^\s*[*-]\s+/, '• ')
            .split(/(\*\*[^*]+\*\*)/)
            .map((part, j) => (part.startsWith('**') && part.endsWith('**') ? <b key={j}>{part.slice(2, -2)}</b> : <span key={j}>{part.replace(/\*/g, '')}</span>))}
        </p>
      ))}
    </>
  )
}

const MAX_DICTATION_S = 60

const SUGGESTIONS = ['Explique-moi ce mot', 'Donne-moi d’autres exemples', 'Comment le retenir ?', 'Explique la grammaire de la phrase']

export function TutorSheet() {
  const st = useSyncExternalStore(subscribeTutor, getTutorState)
  const [key, setKey] = useState(getAiKey())
  const [draftKey, setDraftKey] = useState('')
  const [msgs, setMsgs] = useState<ChatMsg[]>([])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const end = useRef<HTMLDivElement>(null)
  // Dictée : « idle » → « rec » (on enregistre) → « stt » (Gemini transcrit) → texte dans la case.
  const [voice, setVoice] = useState<'idle' | 'rec' | 'stt'>('idle')
  const [elapsed, setElapsed] = useState(0)
  const dict = useRef<Dictation | null>(null)

  useEffect(() => {
    setMsgs([])
    setErr(null)
  }, [st.context])
  // Fermeture du robot pendant l'enregistrement : on coupe le micro.
  useEffect(() => {
    if (!st.open && dict.current) {
      dict.current.cancel()
      dict.current = null
      setVoice('idle')
    }
  }, [st.open])
  useEffect(() => {
    if (voice !== 'rec') return
    const t0 = Date.now()
    const id = setInterval(() => {
      const s = Math.floor((Date.now() - t0) / 1000)
      setElapsed(s)
      if (s >= MAX_DICTATION_S) void stopDictation()
    }, 250)
    return () => clearInterval(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [voice])
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' })
  }, [msgs, busy])

  async function beginDictation() {
    if (busy || voice !== 'idle') return
    setErr(null)
    setElapsed(0)
    try {
      dict.current = await startDictation()
      setVoice('rec')
    } catch (e) {
      const name = (e as { name?: string })?.name
      setErr(
        name === 'NotAllowedError'
          ? 'Micro refusé. Sur iPhone : Réglages > Safari > Micro > Autoriser (ou « Demander »), puis réessaie.'
          : `Impossible d’ouvrir le micro (${(e as Error)?.message ?? e}).`,
      )
    }
  }

  async function stopDictation() {
    const d = dict.current
    if (!d) return
    dict.current = null
    setVoice('stt')
    try {
      const { base64, type, seconds } = await d.finish()
      if (seconds < 0.6) {
        setVoice('idle')
        return
      }
      const text = await transcribeAudio(key, base64, type, st.context)
      if (!text) setErr('Je n’ai rien entendu. Rapproche-toi du micro et réessaie.')
      else setInput((cur) => (cur.trim() ? `${cur.trim()} ${text}` : text))
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    } finally {
      setVoice('idle')
    }
  }

  function cancelDictation() {
    dict.current?.cancel()
    dict.current = null
    setVoice('idle')
  }

  if (!st.open) return null

  const send = async (q: string) => {
    if (!q.trim() || busy) return
    const next: ChatMsg[] = [...msgs, { role: 'user', text: q.trim() }]
    setMsgs(next)
    setInput('')
    setBusy(true)
    setErr(null)
    try {
      const a = await askTutor(key, st.context, next, (partial) => setMsgs([...next, { role: 'model', text: partial }]))
      setMsgs([...next, { role: 'model', text: a }])
    } catch (e) {
      setMsgs(next)
      setErr(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="tutor-backdrop" onClick={closeTutor}>
      <div className="tutor-sheet" role="dialog" aria-label="Robô, ton tuteur" onClick={(e) => e.stopPropagation()}>
        <div className="row spread">
          <b>🤖 Robô, ton tuteur</b>
          <button className="icon-btn" onClick={closeTutor} aria-label="Fermer">
            ✕
          </button>
        </div>
        {!key ? (
          <div className="stack" style={{ marginTop: 8 }}>
            <p className="small" style={{ margin: 0 }}>
              Le robot utilise Gemini, l’IA gratuite de Google. Il faut une clé (gratuite) une seule fois :
            </p>
            <ol className="small" style={{ margin: 0, paddingLeft: 18 }}>
              <li>
                Ouvre{' '}
                <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">
                  aistudio.google.com/apikey
                </a>{' '}
                et connecte-toi avec ton compte Google.
              </li>
              <li>Touche « Create API key » (Créer une clé), puis copie la clé.</li>
              <li>Colle-la ici. Elle reste sur ton téléphone.</li>
            </ol>
            <input className="text-input" placeholder="Colle ta clé ici" value={draftKey} onChange={(e) => setDraftKey(e.target.value)} autoCapitalize="off" autoCorrect="off" spellCheck={false} />
            <button
              className="btn block"
              disabled={draftKey.trim().length < 20}
              onClick={() => {
                setAiKey(draftKey)
                setKey(draftKey.trim())
              }}
            >
              Enregistrer la clé
            </button>
            <p className="small muted" style={{ margin: 0 }}>
              Version gratuite : Google peut utiliser tes questions pour améliorer ses modèles. N’y mets rien de personnel.
            </p>
          </div>
        ) : (
          <>
            <div className="tutor-msgs">
              {msgs.length === 0 && (
                <div className="small muted">Pose ta question sur ce que tu as à l’écran : un mot, une phrase, une conjugaison, une différence…</div>
              )}
              {msgs.map((m, i) => (
                <div key={i} className={`tutor-msg ${m.role}`}>
                  {m.role === 'model' ? <Rich text={m.text} /> : m.text}
                </div>
              ))}
              {busy && msgs[msgs.length - 1]?.role !== 'model' && <div className="tutor-msg model typing">Robô réfléchit…</div>}
              {err && <div className="notice small">{err}</div>}
              <div ref={end} />
            </div>
            {msgs.length === 0 && (
              <div className="tutor-sugg">
                {SUGGESTIONS.map((s) => (
                  <button key={s} className="chip" onClick={() => void send(s)}>
                    {s}
                  </button>
                ))}
              </div>
            )}
            {voice === 'rec' ? (
              <div className="tutor-input tutor-rec" role="status" aria-live="polite">
                <button type="button" className="btn ghost" onClick={cancelDictation} aria-label="Annuler la dictée">
                  ✕
                </button>
                <div className="tutor-rec-info">
                  <span className="rec-line">
                    <span className="rec-dot" aria-hidden />
                    Je t’écoute… {Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, '0')}
                  </span>
                  <span className="small muted">Français et portugais mélangés, c’est permis.</span>
                </div>
                <button type="button" className="btn" onClick={() => void stopDictation()}>
                  Terminé
                </button>
              </div>
            ) : (
              <form
                className="tutor-input"
                onSubmit={(e) => {
                  e.preventDefault()
                  void send(input)
                }}
              >
                {recorderSupported() && (
                  <button
                    type="button"
                    className={`btn ghost tutor-mic${voice === 'stt' ? ' wait' : ''}`}
                    onClick={() => void beginDictation()}
                    disabled={busy || voice !== 'idle'}
                    aria-label="Dicter ma question"
                  >
                    <IconMic width={20} height={20} />
                  </button>
                )}
                <input
                  className="text-input"
                  placeholder={voice === 'stt' ? 'Robô écrit ce que tu as dit…' : 'Écris ou dicte…'}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  enterKeyHint="send"
                  disabled={voice === 'stt'}
                />
                <button className="btn" disabled={busy || voice !== 'idle' || !input.trim()}>
                  Envoyer
                </button>
              </form>
            )}
          </>
        )}
      </div>
    </div>
  )
}

/** Réglages : changer ou effacer la clé. */
export function TutorKeySetting() {
  const [has, setHas] = useState(!!getAiKey())
  const [test, setTest] = useState<{ text: string; err?: boolean; busy?: boolean } | null>(null)
  const run = async () => {
    setTest({ text: 'Test en cours…', busy: true })
    const t0 = performance.now()
    try {
      const reply = await askTutor(getAiKey(), '(test depuis les Réglages)', [
        { role: 'user', text: 'Test de connexion : réponds seulement « Olá! Estou pronto. » suivi de sa traduction française.' },
      ])
      const s = ((performance.now() - t0) / 1000).toFixed(1)
      setTest({ text: `✅ Le robot répond (${lastWorkingModel() ?? 'Gemini'}, ${s} s) : ${reply.replace(/\*\*/g, '').slice(0, 120)}` })
    } catch (e) {
      setTest({ text: `❌ ${(e as Error).message}`, err: true })
    }
  }
  return (
    <div className="stack">
      <div className="row spread" style={{ gap: 8 }}>
        <div>
          <b>Robot tuteur (Gemini)</b>
          <div className="small muted">{has ? 'Clé enregistrée sur cet appareil.' : 'Pas encore de clé : touche 🤖 sur une fiche pour l’ajouter.'}</div>
        </div>
        {has && (
          <button
            className="btn ghost small"
            onClick={() => {
              setAiKey('')
              setHas(false)
              setTest(null)
            }}
          >
            Effacer la clé
          </button>
        )}
      </div>
      {has && (
        <button className="btn ghost small" disabled={test?.busy} onClick={run}>
          Tester le robot
        </button>
      )}
      {test && (
        <div className={`small ${test.err ? 'notice err' : 'muted'}`} role="status">
          {test.text}
        </div>
      )}
    </div>
  )
}
