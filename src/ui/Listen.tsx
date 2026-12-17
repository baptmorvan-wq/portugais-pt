// Volet du jour « Écoute une histoire » (core/strand.ts) : trois phrases d'une histoire presque
// entièrement connue, entendues sans texte ; on choisit leur sens, puis on lit la phrase.
// Sans son (« Je ne peux pas écouter ») : la phrase est écrite, on la lit.
import { useEffect, useRef, useState } from 'react'
import type { ListenQ } from '../core/strand'
import { canSpeak, stop as stopAudio } from '../platform/tts'
import { isPaused, pause } from '../platform/pause'
import { sfx } from '../platform/feedback'
import { AudioButton, useSpeak } from './Audio'
import { PtText } from './PtText'
import type { FlashScore } from './Flash'
import { useApp } from './context'

/**
 * Le texte s'efface au fil des réussites (Montero Perez et al. 2014 : texte complet, puis
 * mots-clés, puis rien). Compteur des sens trouvés sans aide, toutes leçons confondues.
 */
const OK_KEY = 'fala.listenOk'
export const KEYWORDS_FROM = 6
export const AUDIO_ONLY_FROM = 15
type Help = 'phrase' | 'mots' | 'aucune'
function helpLevel(): Help {
  const n = Number(localStorage.getItem(OK_KEY) ?? '0') || 0
  return n >= AUDIO_ONLY_FROM ? 'aucune' : n >= KEYWORDS_FROM ? 'mots' : 'phrase'
}
/** Mots-clés : les mots d'au moins 4 lettres, les autres remplacés par « … ». */
export function keywords(pt: string): string {
  return pt
    .split(/\s+/)
    .map((w) => (w.replace(/[^\p{L}]/gu, '').length >= 4 ? w.replace(/[.,;:!?«»"]/g, '') : '…'))
    .join(' ')
    .replace(/(… )+…/g, '…')
}

const TEST = typeof window !== 'undefined' && !!(window as unknown as { __FALA_TEST__?: boolean }).__FALA_TEST__

export function Listen({ qs, title, onDone }: { qs: ListenQ[]; title: string; onDone: (s: FlashScore) => void }) {
  const { settings } = useApp()
  const say = useSpeak()
  const [k, setK] = useState(0)
  const [picked, setPicked] = useState<string | null>(null)
  const [shown, setShown] = useState(false)
  const [score, setScore] = useState<FlashScore>({ ok: 0, total: 0, helped: 0 })
  const [noAudio, setNoAudio] = useState(() => isPaused('audio') || !canSpeak())
  const ended = useRef(false)
  const [help] = useState<Help>(helpLevel)
  const q = qs[k] as ListenQ | undefined

  useEffect(() => {
    if (q && !noAudio) void say(q.pt).catch(() => undefined)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [k])

  const choose = (fr: string) => {
    if (!q || picked) return
    setPicked(fr)
    const ok = fr === q.fr
    setScore((s) => ({ ok: s.ok + (ok ? 1 : 0), total: s.total + 1, helped: (s.helped ?? 0) + (ok && shown && !noAudio ? 1 : 0) }))
    if (ok && !shown && !noAudio) localStorage.setItem(OK_KEY, String((Number(localStorage.getItem(OK_KEY) ?? '0') || 0) + 1))
    if (settings.sound) {
      if (ok) sfx.correct()
      else sfx.wrong()
    }
  }

  const goOn = () => {
    stopAudio()
    if (k + 1 >= qs.length) {
      if (ended.current) return
      ended.current = true
      onDone(score)
      return
    }
    setPicked(null)
    setShown(false)
    setK(k + 1)
  }

  const noListen = () => {
    pause('audio')
    stopAudio()
    setNoAudio(true)
  }

  if (!q) return null
  return (
    <div className="flash listen" data-help={help}>
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <div className="ex-label">
          Histoire · <span lang="pt-PT">{title}</span>
        </div>
        <span className="small muted">
          {k + 1} / {qs.length}
        </span>
      </div>
      <div className="ex-title">{noAudio ? 'Que veut dire cette phrase ?' : 'Écoute, puis choisis le sens.'}</div>
      <div className="flash-prompt">
        {noAudio ? (
          <PtText text={q.pt} className="vq-text" />
        ) : (
          <>
            <div className="row" style={{ gap: 12, justifyContent: 'center', alignItems: 'center' }}>
              <AudioButton text={q.pt} big />
              <AudioButton text={q.pt} slow />
            </div>
            {picked ? (
              <PtText text={q.pt} className="vq-text" />
            ) : shown ? (
              help === 'mots' ? (
                <div className="vq-text listen-keys" lang="pt-PT">
                  {keywords(q.pt)}
                </div>
              ) : (
                <PtText text={q.pt} className="vq-text" />
              )
            ) : (
              help !== 'aucune' && (
                <button className="btn ghost small" onClick={() => setShown(true)}>
                  {help === 'mots' ? 'Afficher les mots-clés' : 'Afficher la phrase'} <span className="muted">(moitié des points)</span>
                </button>
              )
            )}
          </>
        )}
      </div>
      <div className={`ear-choices listen-choices${picked ? ' done' : ''}`} role="group" aria-label="Sens de la phrase">
        {q.choices.map((fr) => {
          let cls = 'choice'
          if (picked) {
            if (fr === q.fr) cls += ' right'
            else if (fr === picked) cls += ' wrong shake'
          }
          return (
            <button key={fr} className={cls} disabled={!!picked} onClick={() => choose(fr)} data-correct={TEST && !picked && fr === q.fr ? 'true' : undefined}>
              {fr}
            </button>
          )
        })}
      </div>
      {picked ? (
        <div style={{ marginTop: 'auto', paddingTop: 16 }}>
          <button className="btn block" onClick={goOn}>
            Continuer
          </button>
        </div>
      ) : (
        !noAudio && (
          <div style={{ marginTop: 'auto', paddingTop: 16, textAlign: 'center' }}>
            <button className="btn ghost small" onClick={noListen}>
              Je ne peux pas écouter
            </button>
          </div>
        )
      )}
    </div>
  )
}
