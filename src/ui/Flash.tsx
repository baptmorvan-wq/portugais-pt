// Écoute éclair : on entend une phrase sans repère de temps (« Ele fez o jantar. ») et on touche
// Avant / Maintenant / Bientôt. Ça habitue l'oreille aux terminaisons (fala, falou, falava, vai falar).
// Sans son (« Je ne peux pas écouter ») : la phrase est écrite, on la lit.
import { useEffect, useRef, useState } from 'react'
import { WHEN_LABEL, type FlashQ, type When } from '../core/lessonVerbs'
import { canSpeak, stop as stopAudio } from '../platform/tts'
import { isPaused, pause } from '../platform/pause'
import { sfx } from '../platform/feedback'
import { AudioButton, useSpeak } from './Audio'
import { PtText } from './PtText'
import { useApp } from './context'

const TEST = typeof window !== 'undefined' && !!(window as unknown as { __FALA_TEST__?: boolean }).__FALA_TEST__
const ORDER: When[] = ['avant', 'maintenant', 'bientot']
// « Touche un mot pour le comprendre » : montré tant qu'on n'a jamais touché un mot de l'Écoute éclair.
const TAP_KEY = 'fala.flashTapped'

export interface FlashScore {
  ok: number
  total: number
  /** Bonnes réponses données après « Afficher la phrase » (moitié des points). */
  helped?: number
}

/** Pastéis gagnés : 5 par bonne réponse, la moitié si la phrase était affichée. */
export function flashPoints(s: FlashScore): number {
  const helped = s.helped ?? 0
  return Math.round((s.ok - helped) * 5 + helped * 2.5)
}

/**
 * `next` donne la phrase suivante (null : fini). `seconds` : partie chronométrée (section Verbes).
 */
export function Flash({ next, seconds, onDone }: { next: () => FlashQ | null; seconds?: number; onDone: (s: FlashScore) => void }) {
  const { settings } = useApp()
  const say = useSpeak()
  const [q, setQ] = useState<FlashQ | null>(() => next())
  const [picked, setPicked] = useState<When | null>(null)
  const [score, setScore] = useState<FlashScore>({ ok: 0, total: 0, helped: 0 })
  // « Afficher la phrase » : trop dur à l'oreille, on la lit (la bonne réponse rapporte moitié moins).
  const [shown, setShown] = useState(false)
  const [noAudio, setNoAudio] = useState(() => isPaused('audio') || !canSpeak())
  const [left, setLeft] = useState(seconds ?? 0)
  const [tapped, setTapped] = useState(() => localStorage.getItem(TAP_KEY) === '1')
  const onWord = () => {
    if (tapped) return
    localStorage.setItem(TAP_KEY, '1')
    setTapped(true)
  }
  const ended = useRef(false)
  const scoreRef = useRef(score)
  scoreRef.current = score
  const leftRef = useRef(left)
  leftRef.current = left

  const end = () => {
    if (ended.current) return
    ended.current = true
    stopAudio()
    onDone(scoreRef.current)
  }

  useEffect(() => {
    if (q && !noAudio) void say(q.text).catch(() => undefined)
    if (!q) end()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q])

  // Chrono : la partie s'arrête à zéro (la réponse en cours compte encore).
  useEffect(() => {
    if (!seconds) return
    // Chrono en pause tant qu'on regarde la réponse (toucher les mots, réécouter).
    if (picked) return
    const t = setInterval(() => setLeft((s) => Math.max(0, s - 1)), 1000)
    return () => clearInterval(t)
  }, [seconds, picked])
  useEffect(() => {
    if (seconds && left === 0 && !picked) end()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [left, picked])

  const choose = (w: When) => {
    if (!q || picked) return
    setPicked(w)
    const ok = w === q.when
    setScore((s) => ({ ok: s.ok + (ok ? 1 : 0), total: s.total + 1, helped: (s.helped ?? 0) + (ok && shown && !noAudio ? 1 : 0) }))
    if (settings.sound) {
      if (ok) sfx.correct()
      else sfx.wrong()
    }
  }

  // On reste sur la question après la réponse : phrase écrite, mots touchables, puis Continuer.
  const goOn = () => {
    stopAudio()
    setPicked(null)
    setShown(false)
    if (seconds && leftRef.current === 0) return end()
    setQ(next())
  }

  const noListen = () => {
    pause('audio')
    stopAudio()
    setNoAudio(true)
  }

  if (!q) return null
  return (
    <div className="flash">
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <div className="ex-label">Écoute éclair</div>
        {seconds ? (
          <span className={`flash-timer${left <= 10 ? ' low' : ''}`} aria-label={`${left} secondes`}>
            {left} s
          </span>
        ) : (
          <span className="small muted">{score.ok} / {score.total}</span>
        )}
      </div>
      <div className="ex-title">C’est quand ?</div>
      <div className="flash-prompt">
        {noAudio ? (
          <PtText text={q.text} className="vq-text" hideTenseOf={picked ? undefined : q.inf} onWord={onWord} />
        ) : (
          <>
            <div className="row" style={{ gap: 12, justifyContent: 'center', alignItems: 'center' }}>
              <AudioButton text={q.text} big />
              <AudioButton text={q.text} slow />
            </div>
            {picked || shown ? (
              <PtText text={q.text} className="vq-text" hideTenseOf={picked ? undefined : q.inf} onWord={onWord} />
            ) : (
              <button className="btn ghost small" onClick={() => setShown(true)}>
                Afficher la phrase <span className="muted">(moitié des points)</span>
              </button>
            )}
          </>
        )}
        {!picked && !tapped && (noAudio || shown) && <div className="small muted flash-tap">Touche un mot pour le comprendre.</div>}
      </div>
      <div className="flash-choices" role="group" aria-label="Moment">
        {ORDER.map((w) => {
          let cls = `choice flash-${w}`
          if (picked) {
            if (w === q.when) cls += ' right'
            else if (w === picked) cls += ' wrong shake'
          }
          return (
            <button key={w} className={cls} disabled={!!picked} onClick={() => choose(w)} data-correct={TEST && !picked && w === q.when ? 'true' : undefined}>
              {WHEN_LABEL[w]}
            </button>
          )
        })}
      </div>
      {seconds ? <div className="small muted" style={{ textAlign: 'center' }}>{score.ok} bonne{score.ok > 1 ? 's' : ''} réponse{score.ok > 1 ? 's' : ''}</div> : null}
      {picked ? (
        <div style={{ marginTop: 'auto', paddingTop: 16 }}>
          <button className="btn block" onClick={goOn}>
            Continuer
          </button>
        </div>
      ) : !noAudio && (
        <div style={{ marginTop: 'auto', paddingTop: 16, textAlign: 'center' }}>
          <button className="btn ghost small" onClick={noListen}>
            Je ne peux pas écouter
          </button>
        </div>
      )}
    </div>
  )
}
