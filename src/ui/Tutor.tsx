import { Fragment, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { isNativeApp } from '../platform/native'
import { askFiche, askTutor, closeTutor, getAiKey, getTutorState, isNetworkError, lastWorkingModel, openTutor, setAiKey, subscribeTutor, transcribeAudio, type ChatMsg } from '../platform/ai'
import { recorderSupported, startDictation, type Dictation } from '../platform/recorder'
import { looksSpanish } from '../platform/liveTranscribe'
import { enqueueQuestion } from '../platform/tutorQueue'
import { IconMic } from './icons'
import { useOnline } from './useOnline'
import { openQueuePanel, QueueStrip } from './TutorQueue'
import { Rich } from './Rich'
import { Sardi } from './Sardi'
import { Drawn } from './Drawn'
import { makeFiche } from './Fiches'
import { collectQuestion, collecteActive, getConsent, setConsent, subscribeConsent } from '../platform/collecte'

/** Message affiché dans la fenêtre de Sardi ; `queued` : gardé dans la file, réponse au retour du réseau. */
type Msg = ChatMsg & { queued?: boolean; voice?: number }

/** Petit bouton Sardi à placer à côté d'un mot, d'une phrase ou d'un exercice. */
export function TutorButton({ context, label }: { context: string; label?: string }) {
  return (
    <button type="button" className="tutor-btn" onClick={() => openTutor(context)} aria-label={label ? (label.includes('Sardi') ? label : `${label} Demander à Sardi (IA)`) : 'Poser une question à Sardi (IA)'}>
      <Sardi size={34} />
      {label && <span>{label}</span>}
    </button>
  )
}

/** Sardi toujours visible sur les écrans principaux : ouvre la tutrice avec l'écran affiché. */
export function SardiFab({ context }: { context: string }) {
  const hidden = useSyncExternalStore(subscribeFab, () => fabHiders > 0)
  if (hidden) return null
  return (
    <button type="button" className="sardi-fab" onClick={() => openTutor(context)}>
      <span className="sardi-fab-disc">
        <Sardi size={68} />
      </span>
      <span className="sardi-fab-label">
        Demander à Sardi <small>(IA)</small>
      </span>
    </button>
  )
}

// Écrans d'exercice dans un onglet (ex. Verbes) : le bouton flottant ne doit cacher aucun bouton.
let fabHiders = 0
const fabSubs = new Set<() => void>()
function subscribeFab(f: () => void) {
  fabSubs.add(f)
  return () => {
    fabSubs.delete(f)
  }
}
/** Masque le bouton flottant de Sardi tant que `hide` est vrai (exercice en plein écran). */
export function useHideSardiFab(hide: boolean) {
  useEffect(() => {
    if (!hide) return
    fabHiders++
    fabSubs.forEach((f) => f())
    return () => {
      fabHiders--
      fabSubs.forEach((f) => f())
    }
  }, [hide])
}

const MAX_DICTATION_S = 60

const SUGGESTIONS = ['Explique-moi ce mot', 'Donne-moi d’autres exemples', 'Comment le retenir ?', 'Explique la grammaire de la phrase']

export function TutorSheet() {
  const st = useSyncExternalStore(subscribeTutor, getTutorState)
  const [key, setKey] = useState(getAiKey())
  const [draftKey, setDraftKey] = useState('')
  const [msgs, setMsgs] = useState<Msg[]>([])
  const online = useOnline()
  // Une conversation par ouverture du robot sur un écran : sert à regrouper les questions en attente.
  const conv = useRef('')
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const end = useRef<HTMLDivElement>(null)
  // Dictée : « idle » → « rec » (on enregistre) → « stt » (Gemini transcrit) → texte dans la case.
  const [voice, setVoice] = useState<'idle' | 'rec' | 'stt'>('idle')
  const [elapsed, setElapsed] = useState(0)
  const dict = useRef<Dictation | null>(null)
  // Texte reconnu en direct pendant qu'on parle ; `liveDown` : le direct ne marche pas (texte à la fin).
  const [live, setLive] = useState('')
  const [liveDown, setLiveDown] = useState(false)
  const box = useRef<HTMLTextAreaElement>(null)
  // Appui long sur une explication de Sardi : menu « Faire une fiche » / « Copier ».
  const [menu, setMenu] = useState<number | null>(null)
  const press = useRef<{ t: ReturnType<typeof setTimeout>; x: number; y: number } | null>(null)
  const liveBox = useRef<HTMLDivElement>(null)

  useEffect(() => {
    setMsgs(st.initial ?? [])
    setErr(null)
    setMenu(null)
    conv.current = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
  }, [st.context, st.initial])

  /** Messages réellement échangés avec le robot (sans les questions en attente). */
  const history = (list: Msg[]): ChatMsg[] => list.filter((m) => !m.queued).map(({ role, text }) => ({ role, text }))

  /** Sans réseau : la question est gardée sur le téléphone. */
  async function queue(text: string, audio?: { base64: string; type: string; seconds: number }) {
    // Texte écrit avant un enregistrement gardé hors ligne (le texte seul passe déjà par send).
    if (audio && text) collectQuestion(text, st.context, 'ecrit')
    await enqueueQuestion({
      conv: conv.current,
      context: st.context,
      history: history(msgs),
      text,
      ...(audio ? { audio: audio.base64, audioType: audio.type, seconds: audio.seconds } : {}),
    })
    setMsgs((cur) => [...cur, { role: 'user', text: text || 'Question vocale', queued: true, voice: audio ? Math.round(audio.seconds) : undefined }])
  }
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

  // La case grandit avec le texte : la phrase entière reste visible (puis défile si elle est très longue).
  useEffect(() => {
    const el = box.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight + 4}px`
  }, [input, voice, st.open])
  useEffect(() => {
    const el = liveBox.current
    if (el) el.scrollTop = el.scrollHeight
  }, [live])

  async function beginDictation() {
    if (busy || voice !== 'idle') return
    setErr(null)
    setElapsed(0)
    setLive('')
    setLiveDown(false)
    try {
      dict.current = await startDictation(online && key ? { key, onText: setLive, onFail: () => setLiveDown(true) } : undefined)
      setVoice('rec')
    } catch (e) {
      const name = (e as { name?: string })?.name
      setErr(
        name === 'NotAllowedError'
          ? isNativeApp()
            ? 'Micro refusé. Sur iPhone : Réglages > Fala > Micro, puis réessaie.'
            : 'Micro refusé. Sur iPhone : Réglages > Safari > Micro > Autoriser (ou « Demander »), puis réessaie.'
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
      const { base64, type, seconds, live: heard } = await d.finish()
      if (seconds < 0.6 && !heard) {
        setVoice('idle')
        return
      }
      // Le texte est déjà arrivé en direct : il va dans la case tout de suite.
      // (sauf s'il a visiblement été écrit en espagnol : on retranscrit alors l'enregistrement)
      if (heard && !(online && key && looksSpanish(heard))) {
        setInput((cur) => (cur.trim() ? `${cur.trim()} ${heard}` : heard))
        return
      }
      // Pas de réseau (ou pas encore de clé) : l'enregistrement part dans la file, avec ce qui est déjà écrit.
      if (!online || !key) {
        await queue(input.trim(), { base64, type, seconds })
        setInput('')
        return
      }
      try {
        const text = await transcribeAudio(key, base64, type, st.context)
        if (!text) setErr('Je n’ai rien entendu. Rapproche-toi du micro et réessaie.')
        else setInput((cur) => (cur.trim() ? `${cur.trim()} ${text}` : text))
      } catch (e) {
        if (!isNetworkError(e)) throw e
        await queue(input.trim(), { base64, type, seconds })
        setInput('')
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    } finally {
      setVoice('idle')
      setLive('')
    }
  }

  function cancelDictation() {
    dict.current?.cancel()
    dict.current = null
    setVoice('idle')
    setLive('')
  }

  if (!st.open) return null

  const send = async (q: string, origine: 'ecrit' | 'suggestion' = 'ecrit') => {
    if (!q.trim() || busy) return
    setErr(null)
    collectQuestion(q, st.context, origine)
    if (!online || !key) {
      setInput('')
      await queue(q.trim()).catch((e) => setErr(String(e)))
      return
    }
    const next: Msg[] = [...msgs, { role: 'user', text: q.trim() }]
    setMsgs(next)
    setInput('')
    setBusy(true)
    try {
      const a = await askTutor(key, st.context, history(next), (partial) => setMsgs([...next, { role: 'model', text: partial }]))
      setMsgs([...next, { role: 'model', text: a }])
    } catch (e) {
      if (isNetworkError(e)) {
        // Le réseau a lâché en route : la question est gardée pour plus tard.
        setMsgs(msgs)
        await queue(q.trim())
      } else {
        setMsgs(next)
        setErr(e instanceof Error ? e.message : String(e))
      }
    } finally {
      setBusy(false)
    }
  }
  const queuedCount = msgs.filter((m) => m.queued).length

  return (
    <div className="tutor-backdrop" onClick={closeTutor}>
      <div className="tutor-sheet" role="dialog" aria-label="Sardi, ta tutrice" onClick={(e) => e.stopPropagation()}>
        <div className="row spread">
          <div className="tutor-head">
            <Sardi size={58} mood={busy && msgs[msgs.length - 1]?.role !== 'model' ? 'think' : voice === 'stt' ? 'think' : 'idle'} says={msgs[msgs.length - 1]?.role === 'model' ? msgs[msgs.length - 1].text : null} />
            <div>
              <b>Sardi</b>
              <small>Ta tutrice de portugais (IA)</small>
            </div>
          </div>
          <button className="icon-btn" onClick={closeTutor} aria-label="Fermer">
            <Drawn name="close" />
          </button>
        </div>
        {!key && online ? (
          <div className="stack" style={{ marginTop: 8 }}>
            <p className="small" style={{ margin: 0 }}>
              Sardi utilise Gemini, l’IA gratuite de Google. Il faut une clé (gratuite) une seule fois :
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
            <div
              className="tutor-msgs"
              onPointerDown={(e) => {
                if (menu !== null && !(e.target as Element).closest?.('.msg-menu')) setMenu(null)
              }}
            >
              {!online && (
                <div className="notice info small" role="status">
                  <Drawn name="offline" className="ic" />Pas de réseau : pose quand même tes questions, à l’écrit ou au micro. Elles sont gardées sur le téléphone ; dès que tu as du réseau,
                  touche « Envoyer mes questions » sur l’accueil pour voir les réponses.
                </div>
              )}
              {online && !key && (
                <div className="notice info small" role="status">
                  Ajoute ta clé Gemini (Réglages) pour que Sardi réponde. En attendant, tes questions sont gardées.
                </div>
              )}
              <ShareNotice />
              {msgs.length === 0 && (
                <div className="small muted">Pose ta question sur ce que tu as à l’écran : un mot, une phrase, une conjugaison, une différence…</div>
              )}
              {msgs.map((m, i) => {
                // Seule une réponse finie de Sardi (pas en cours d'écriture) donne une fiche.
                const canFiche = m.role === 'model' && !m.queued && !(busy && i === msgs.length - 1) && m.text.length > 40
                const endPress = () => {
                  if (press.current) clearTimeout(press.current.t)
                  press.current = null
                }
                return (
                  <Fragment key={i}>
                    <div
                      className={`tutor-msg ${m.role}${m.queued ? ' queued' : ''}${canFiche ? ' pressable' : ''}${menu === i ? ' pressed' : ''}`}
                      data-testid={canFiche ? 'sardi-reponse' : undefined}
                      onPointerDown={
                        canFiche
                          ? (e) => {
                              endPress()
                              press.current = { x: e.clientX, y: e.clientY, t: setTimeout(() => setMenu(i), 450) }
                            }
                          : undefined
                      }
                      onPointerMove={(e) => {
                        const p = press.current
                        if (p && Math.hypot(e.clientX - p.x, e.clientY - p.y) > 10) endPress()
                      }}
                      onPointerUp={endPress}
                      onPointerCancel={endPress}
                      onContextMenu={
                        canFiche
                          ? (e) => {
                              e.preventDefault()
                              setMenu(i)
                            }
                          : undefined
                      }
                    >
                      {m.role === 'model' ? <Rich text={m.text} /> : m.text}
                      {m.voice !== undefined && <span className="small"> ({m.voice} s)</span>}
                      {m.queued && <div className="tutor-queued-tag"><Drawn name="hourglass" className="ic" />En attente du réseau</div>}
                    </div>
                    {menu === i && (
                      <div className="msg-menu" role="menu">
                        <button
                          role="menuitem"
                          className="btn small"
                          onClick={() => {
                            setMenu(null)
                            const q = msgs[i - 1]?.role === 'user' ? msgs[i - 1].text : undefined
                            void makeFiche(askFiche(m.text, q, st.context))
                          }}
                        >
                          <Drawn name="fiche" className="ic" />
                          Faire une fiche
                        </button>
                        <button
                          role="menuitem"
                          className="btn ghost small"
                          onClick={() => {
                            setMenu(null)
                            void navigator.clipboard?.writeText(m.text.replace(/\*\*/g, '')).catch(() => undefined)
                          }}
                        >
                          Copier
                        </button>
                      </div>
                    )}
                  </Fragment>
                )
              })}
              {queuedCount > 0 && (
                <div className="small muted" role="status">
                  {queuedCount === 1 ? 'Question gardée.' : `${queuedCount} questions gardées.`} Sardi répondra quand tu auras du réseau.{' '}
                  <button type="button" className="link-btn" onClick={() => openQueuePanel()}>
                    Voir la file
                  </button>
                </div>
              )}
              {online && <QueueStrip />}
              {busy && msgs[msgs.length - 1]?.role !== 'model' && <div className="tutor-msg model typing">Sardi réfléchit…</div>}
              {err && <div className="notice small">{err}</div>}
              <div ref={end} />
            </div>
            {msgs.length === 0 && !input.trim() && voice === 'idle' && (
              <div className="tutor-sugg">
                {SUGGESTIONS.map((s) => (
                  <button key={s} className="chip" onClick={() => void send(s, 'suggestion')}>
                    {s}
                  </button>
                ))}
              </div>
            )}
            {voice === 'rec' || (voice === 'stt' && live) ? (
              <div className="tutor-rec-wrap" role="status" aria-live="polite">
                <div className="tutor-input tutor-rec">
                  <button type="button" className="btn ghost" onClick={cancelDictation} aria-label="Annuler la dictée" disabled={voice !== 'rec'}>
                    <Drawn name="close" />
                  </button>
                  <div className="tutor-rec-info">
                    <span className="rec-line">
                      <span className="rec-dot" aria-hidden />
                      Je t’écoute… {Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, '0')}
                    </span>
                    <span className="small muted">Français et portugais mélangés, c’est permis.</span>
                  </div>
                  <button type="button" className="btn" onClick={() => void stopDictation()} disabled={voice !== 'rec'}>
                    Terminé
                  </button>
                </div>
                <div ref={liveBox} className={`tutor-live${live ? '' : ' empty'}`} data-testid="dictee-direct">
                  {input.trim() && <span className="muted">{input.trim()} </span>}
                  {live
                    ? // Chaque nouveau mot apparaît en bleu puis se fond dans le texte normal.
                      live.split(/(\s+)/).map((w, i) => (/^\s+$/.test(w) ? w : <span key={i} className="live-word">{w}</span>))
                    : liveDown || !online || !key
                      ? 'Ton texte s’écrira ici quand tu auras fini.'
                      : 'Parle : ton texte s’écrit ici.'}
                  {voice === 'rec' && live && <span className="tutor-caret" aria-hidden />}
                </div>
              </div>
            ) : (
              <form
                className={`tutor-input${input.length > 28 || input.includes('\n') ? ' long' : ''}`}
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
                    aria-label={online ? 'Dicter ma question' : 'Enregistrer ma question (envoyée plus tard)'}
                  >
                    <IconMic width={20} height={20} />
                  </button>
                )}
                <textarea
                  ref={box}
                  rows={1}
                  className="text-input tutor-text"
                  placeholder={voice === 'stt' ? (online ? 'Sardi écrit ce que tu as dit…' : 'Je garde ton enregistrement…') : online ? 'Écris ou dicte…' : 'Écris ou dicte (envoi plus tard)…'}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    // Entrée envoie (comme avant) ; Maj + Entrée va à la ligne.
                    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault()
                      e.currentTarget.form?.requestSubmit()
                    }
                  }}
                  enterKeyHint="send"
                  disabled={voice === 'stt'}
                />
                <button className="btn" disabled={busy || voice !== 'idle' || !input.trim()}>
                  {online && key ? 'Envoyer' : 'Garder'}
                </button>
              </form>
            )}
          </>
        )}
      </div>
    </div>
  )
}

/** Avertissement (une seule fois) : les questions posées à Sardi sont partagées anonymement, refus possible. */
function ShareNotice() {
  const consent = useSyncExternalStore(subscribeConsent, getConsent)
  if (!collecteActive() || consent !== null) return null
  return (
    <div className="notice info small stack share-notice" role="status" data-testid="partage-questions">
      <div>
        Pour améliorer Fala, tes questions à Sardi peuvent être envoyées <b>anonymement</b> (sans ton nom ni ta clé). Elles servent seulement à savoir quoi ajouter
        dans l’app. Tu peux changer d’avis dans les Réglages.
      </div>
      <div className="row" style={{ gap: 8 }}>
        <button type="button" className="btn small" onClick={() => setConsent('oui')}>
          D’accord
        </button>
        <button type="button" className="btn ghost small" onClick={() => setConsent('non')}>
          Non merci
        </button>
      </div>
    </div>
  )
}

/** Réglages : partager ou non ses questions à Sardi (anonymement). */
export function ShareQuestionsSetting() {
  const consent = useSyncExternalStore(subscribeConsent, getConsent)
  if (!collecteActive()) return null
  const on = consent === 'oui'
  return (
    <div className="setting">
      <div>
        <div style={{ fontWeight: 700 }}>Partager mes questions à Sardi</div>
        <div className="small muted">Envoyées anonymement, sans ton nom ni ta clé, pour savoir quoi ajouter dans Fala.</div>
      </div>
      <button className="toggle" role="switch" aria-checked={on} aria-label="Partager mes questions à Sardi" onClick={() => setConsent(on ? 'non' : 'oui')} />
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
      setTest({ text: `Sardi répond (${lastWorkingModel() ?? 'Gemini'}, ${s} s) : ${reply.replace(/\*\*/g, '').slice(0, 120)}` })
    } catch (e) {
      setTest({ text: (e as Error).message, err: true })
    }
  }
  return (
    <div className="stack">
      <div className="row spread" style={{ gap: 8 }}>
        <div>
          <b>Sardi, tutrice IA (Gemini)</b>
          <div className="small muted">{has ? 'Clé enregistrée sur cet appareil.' : 'Pas encore de clé : touche Sardi en bas à droite pour l’ajouter.'}</div>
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
          Tester Sardi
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
