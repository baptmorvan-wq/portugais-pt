// Volet du jour « Sprint » (core/strand.ts) : 30 secondes pour reconnaître le plus de mots
// solides possible. Fluidité (Nation) : rien de nouveau, tout déjà bien su, il faut aller vite.
// Pas de son : rien à adapter pour « Je ne peux pas écouter ». Ne touche pas au planning FSRS.
import { useEffect, useRef, useState } from 'react'
import { SPRINT_SECONDS, type SprintQ } from '../core/strand'
import { sfx } from '../platform/feedback'
import type { FlashScore } from './Flash'
import { useApp } from './context'

const TEST = typeof window !== 'undefined' && !!(window as unknown as { __FALA_TEST__?: boolean }).__FALA_TEST__
/** Temps pendant lequel la bonne réponse reste affichée avant le mot suivant. */
const FLASH_MS = 450

export function Sprint({ qs, seconds = TEST ? 4 : SPRINT_SECONDS, onDone }: { qs: SprintQ[]; seconds?: number; onDone: (s: FlashScore) => void }) {
  const { settings } = useApp()
  const [k, setK] = useState(0)
  const [picked, setPicked] = useState<string | null>(null)
  const [left, setLeft] = useState(seconds)
  const [started, setStarted] = useState(false)
  const [score, setScore] = useState<FlashScore>({ ok: 0, total: 0 })
  const scoreRef = useRef(score)
  scoreRef.current = score
  const ended = useRef(false)
  const q = qs[k % qs.length]

  const end = () => {
    if (ended.current) return
    ended.current = true
    onDone(scoreRef.current)
  }

  useEffect(() => {
    if (!started) return
    const t = setInterval(() => setLeft((s) => Math.max(0, s - 1)), 1000)
    return () => clearInterval(t)
  }, [started])

  const choose = (fr: string) => {
    if (picked || left === 0) return
    setPicked(fr)
    const ok = fr === q.fr
    setScore((s) => ({ ok: s.ok + (ok ? 1 : 0), total: s.total + 1 }))
    if (settings.sound) {
      if (ok) sfx.correct()
      else sfx.wrong()
    }
    setTimeout(() => {
      setPicked(null)
      setK((x) => x + 1)
    }, FLASH_MS)
  }

  if (!started)
    return (
      <div className="flash sprint">
        <div className="ex-label">Sprint des mots</div>
        <div className="ex-title">{seconds} secondes : touche le bon sens, le plus vite possible.</div>
        <div className="sprint-ready">
          <span className="sprint-clock" aria-hidden>
            {seconds}
          </span>
        </div>
        <div style={{ marginTop: 'auto', paddingTop: 16 }}>
          <button className="btn block" onClick={() => setStarted(true)}>
            C’est parti
          </button>
        </div>
      </div>
    )

  if (left === 0)
    return (
      <div className="flash sprint">
        <div className="ex-label">Sprint des mots</div>
        <div className="sprint-ready" role="status">
          <span className="sprint-clock">{score.ok}</span>
          <span className="muted">{score.ok > 1 ? 'mots reconnus' : 'mot reconnu'}</span>
        </div>
        <div style={{ marginTop: 'auto', paddingTop: 16 }}>
          <button className="btn block" onClick={end}>
            Continuer
          </button>
        </div>
      </div>
    )

  return (
    <div className="flash sprint">
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <div className="ex-label">Sprint des mots</div>
        <span className={`flash-timer${left <= 10 ? ' low' : ''}`} aria-label={`${left} secondes`}>
          {left} s
        </span>
      </div>
      <div className="ex-title">Que veut dire ce mot ?</div>
      <div className="flash-prompt">
        <div key={k} className="sprint-word" lang="pt-PT">
          {q.pt}
        </div>
      </div>
      <div className="ear-choices sprint-choices" role="group" aria-label="Sens du mot">
        {q.choices.map((fr) => {
          let cls = 'choice'
          if (picked) {
            if (fr === q.fr) cls += ' right'
            else if (fr === picked) cls += ' wrong shake'
          }
          return (
            <button key={`${k}-${fr}`} className={cls} disabled={!!picked} onClick={() => choose(fr)} data-correct={TEST && !picked && fr === q.fr ? 'true' : undefined}>
              {fr}
            </button>
          )
        })}
      </div>
      <div className="small muted" style={{ textAlign: 'center', marginTop: 8 }}>
        {score.ok} / {score.total}
      </div>
    </div>
  )
}
