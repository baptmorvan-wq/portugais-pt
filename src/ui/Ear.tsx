// Oreille portugaise (voir core/ear.ts) : on entend une phrase, on touche le mot entendu, puis on
// voit ce que l'oreille a vraiment reçu (« semana » → « s'mana ») et la règle en une ligne.
// Sans son (« Je ne peux pas écouter ») : on lit « s'mana » et on retrouve le mot écrit.
import { useEffect, useRef, useState } from 'react'
import { locate, type EarQ } from '../core/ear'
import { canSpeak, stop as stopAudio } from '../platform/tts'
import { isPaused, pause } from '../platform/pause'
import { sfx } from '../platform/feedback'
import { AudioButton, useSpeak } from './Audio'
import type { FlashScore } from './Flash'
import { useApp } from './context'

const TEST = typeof window !== 'undefined' && !!(window as unknown as { __FALA_TEST__?: boolean }).__FALA_TEST__

/** La phrase, le mot travaillé surligné. */
function Marked({ text, word }: { text: string; word: string }) {
  const i = locate(text, word)
  if (i < 0) return <span lang="pt-PT">{text}</span>
  return (
    <span lang="pt-PT">
      {text.slice(0, i)}
      <mark className="ear-mark">{word}</mark>
      {text.slice(i + word.length)}
    </span>
  )
}

export function Ear({ qs, onDone }: { qs: EarQ[]; onDone: (s: FlashScore) => void }) {
  const { settings } = useApp()
  const say = useSpeak()
  const [k, setK] = useState(0)
  const [picked, setPicked] = useState<string | null>(null)
  const [score, setScore] = useState<FlashScore>({ ok: 0, total: 0 })
  const [noAudio, setNoAudio] = useState(() => isPaused('audio') || !canSpeak())
  const ended = useRef(false)
  const q = qs[k] as EarQ | undefined

  useEffect(() => {
    if (q && !noAudio) void say(q.text).catch(() => undefined)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [k])

  const choose = (w: string) => {
    if (!q || picked) return
    setPicked(w)
    const ok = w === q.answer
    setScore((s) => ({ ok: s.ok + (ok ? 1 : 0), total: s.total + 1 }))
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
    setK(k + 1)
  }

  const noListen = () => {
    pause('audio')
    stopAudio()
    setNoAudio(true)
  }

  if (!q) return null
  return (
    <div className="flash ear" data-pair={q.pair ? 'true' : undefined}>
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <div className="ex-label">Oreille portugaise</div>
        <span className="small muted">
          {k + 1} / {qs.length}
        </span>
      </div>
      <div className="ex-title">{noAudio ? 'Quel mot se dit comme ça ?' : 'Quel mot entends-tu ?'}</div>
      {picked ? (
        <div className="ear-reveal" role="status">
          <div className="ear-sentence" hidden={q.pair}>
            <Marked text={q.text} word={q.word} />
            {!noAudio && (
              <span className="row" style={{ gap: 8 }}>
                <AudioButton text={q.text} />
                <AudioButton text={q.text} slow />
              </span>
            )}
          </div>
          {q.fr && !q.pair && <div className="ear-fr">{q.fr}</div>}
          <div className="ear-rule-row">
            <b lang="pt-PT">{q.answer}</b>
            <span className="ear-arrow" aria-hidden>
              →
            </span>
            <span className="ear-heard">« {q.heard} »</span>
            {!noAudio && <AudioButton text={q.answer} />}
          </div>
          <div className="small muted ear-rule">{q.rule}</div>
        </div>
      ) : (
        <div className="flash-prompt">
          {noAudio ? (
            <div className="ear-heard big" aria-label={`Ce qu’on entend : ${q.heard}`}>
              « {q.heard} »
            </div>
          ) : (
            <div
              className="row"
              style={{
                gap: 12,
                justifyContent: 'center',
                alignItems: 'center',
              }}
            >
              <AudioButton text={q.text} big />
              <AudioButton text={q.text} slow />
            </div>
          )}
        </div>
      )}
      <div className={`ear-choices${picked ? ' done' : ''}`} role="group" aria-label="Mot entendu">
        {q.choices.map((w) => {
          let cls = 'choice'
          if (picked) {
            if (w === q.answer) cls += ' right'
            else if (w === picked) cls += ' wrong shake'
          }
          return (
            <button
              key={w}
              lang="pt-PT"
              className={cls}
              disabled={!!picked}
              onClick={() => choose(w)}
              data-correct={TEST && !picked && w === q.answer ? 'true' : undefined}
            >
              {w}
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
