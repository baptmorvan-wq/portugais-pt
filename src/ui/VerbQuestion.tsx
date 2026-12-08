// « Réponds » : une question entendue en portugais (O que fizeste ontem à noite?), à laquelle on
// répond à voix haute. Le micro écoute la réponse et vérifie la forme du verbe.
// Sans micro (« Je ne peux pas parler ») : on choisit la forme dans la réponse écrite.
// Sans son (« Je ne peux pas écouter ») : la question est écrite.
import { useEffect, useMemo, useRef, useState } from 'react'
import { verbData, shortTense } from '../core/verbs'
import { diagnose, type DrillItem } from '../core/verbDrill'
import { formChoices, heardOtherForm, saidForm } from '../core/lessonVerbs'
import { Rating, type Grade } from '../core/srs'
import { mulberry32 } from '../core/rng'
import { cancelListening, listenOnce, sttSupported, stopListening } from '../platform/stt'
import { canSpeak, stop as stopAudio } from '../platform/tts'
import { isPaused, pause } from '../platform/pause'
import { AudioButton, useSpeak } from './Audio'
import { IconMic } from './icons'
import { MiniRow } from './Verbs'
import { Drawn } from './Drawn'

const TEST = typeof window !== 'undefined' && !!(window as unknown as { __FALA_TEST__?: boolean }).__FALA_TEST__

export interface VerbAnswer {
  grade: Grade
  ok: boolean
  ms: number
  given?: string
  /** micro (reconnaissance vocale), choix (sans micro) ou auto (jugé soi-même). */
  mode: 'micro' | 'choix' | 'auto'
}

/** Réponse juste en moins de 10 s (question écoutée comprise) : « Bien » ; plus lent : « Presque ». */
const SLOW_MS = 10000

type Mode = 'mic' | 'self' | 'choice'

export function VerbQuestion({ item, isNew = false, onDone }: { item: DrillItem; isNew?: boolean; onDone: (a: VerbAnswer) => void }) {
  const data = verbData()
  const v = data.verbs[item.inf]
  const ph = item.phrase!
  const say = useSpeak()
  const [mode, setMode] = useState<Mode>(() => (isPaused('mic') ? 'choice' : sttSupported() ? 'mic' : 'self'))
  const [noAudio, setNoAudio] = useState(() => isPaused('audio') || !canSpeak())
  const [showQ, setShowQ] = useState(noAudio)
  // Forme jamais vue : on montre d'abord la réponse, puis on la demande.
  const [studying, setStudying] = useState(isNew)
  const [listening, setListening] = useState(false)
  const [hint, setHint] = useState<string | null>(null)
  const [tries, setTries] = useState(0)
  const [fallback, setFallback] = useState<string | null>(null)
  const [revealed, setRevealed] = useState(false)
  const [result, setResult] = useState<VerbAnswer | null>(null)
  const [picked, setPicked] = useState<string | null>(null)
  const t0 = useRef(Date.now())
  const choices = useMemo(() => formChoices(item, v, mulberry32(item.cardId.length * 977 + item.person)), [item, v])
  const [before, after] = useMemo(() => {
    const i = ph.a!.indexOf(ph.ans)
    return i < 0 ? [ph.a!, ''] : [ph.a!.slice(0, i), ph.a!.slice(i + ph.ans.length)]
  }, [ph])

  const playQ = () => {
    if (!noAudio) void say(ph.q!).catch(() => undefined)
  }
  useEffect(() => {
    if (studying) {
      if (!noAudio) void say(ph.q!).then(() => say(ph.a!)).catch(() => undefined)
    } else playQ()
    t0.current = Date.now()
    return () => cancelListening()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [studying])

  const finish = (a: VerbAnswer) => {
    setResult(a)
    setRevealed(true)
    if (!noAudio) void say(ph.a!).catch(() => undefined)
  }

  const listen = async () => {
    stopAudio()
    setListening(true)
    setFallback(null)
    const ms = Date.now() - t0.current
    const out = await listenOnce({ timeoutMs: 10000, accept: (t) => saidForm(t, ph.ans) })
    setListening(false)
    if (out.kind === 'result') {
      const heard = out.transcripts[0] ?? ''
      if (saidForm(out.transcripts, ph.ans)) {
        finish({ grade: tries === 0 && ms <= SLOW_MS ? Rating.Good : Rating.Hard, ok: true, ms, given: heard, mode: 'micro' })
        return
      }
      const other = heardOtherForm(out.transcripts, v, ph.ans)
      const why = other ? diagnose(other, item, v, data) : null
      if (tries === 0) {
        setTries(1)
        setHint(why && !why.ok ? `${why.hint} Réessaie.` : `J’ai compris « ${heard} ». Réessaie, en articulant le verbe.`)
        return
      }
      setHint(why && !why.ok ? why.hint : `J’ai compris « ${heard} ».`)
      finish({ grade: Rating.Again, ok: false, ms, given: heard, mode: 'micro' })
      return
    }
    // La dictée n'a pas marché : on se juge soi-même (le micro reste disponible pour réessayer).
    setMode('self')
    setFallback(
      out.kind === 'offline'
        ? 'Sans réseau, la dictée de l’iPhone ne répond pas. Dis ta réponse à voix haute, puis vérifie.'
        : out.kind === 'denied'
          ? 'Micro ou dictée refusés. Dis ta réponse à voix haute, puis vérifie.'
          : 'Je n’ai rien entendu. Dis ta réponse à voix haute, puis vérifie (ou réessaie le micro).',
    )
  }

  const choose = (c: string) => {
    if (picked) return
    setPicked(c)
    const ms = Date.now() - t0.current
    const ok = c === ph.ans
    if (!ok) {
      const d = diagnose(c.replace(/^(me|te|se|nos) /, ''), item, v, data)
      setHint(d.ok ? null : d.hint)
    }
    finish({ grade: ok ? (ms <= SLOW_MS ? Rating.Good : Rating.Hard) : Rating.Again, ok, ms, given: c, mode: 'choix' })
  }

  const noListen = () => {
    pause('audio')
    stopAudio()
    setNoAudio(true)
    setShowQ(true)
  }
  const noSpeak = () => {
    pause('mic')
    cancelListening()
    setListening(false)
    setHint(null)
    setMode('choice')
  }

  const question = (
    <div className="vq-question">
      {!noAudio && (
        <div className="row" style={{ justifyContent: 'center', gap: 12 }}>
          <AudioButton text={ph.q!} big />
          <AudioButton text={ph.q!} slow />
        </div>
      )}
      {showQ ? (
        <div className="vq-text" lang="pt-PT">
          {ph.q}
          <div className="small muted" lang="fr">
            {ph.gloss}
          </div>
        </div>
      ) : (
        <button className="btn ghost small" onClick={() => setShowQ(true)}>
          Voir la question
        </button>
      )}
    </div>
  )

  if (studying)
    return (
      <div className="vq">
        <div className="ex-label">Nouvelle forme</div>
        <div className="ex-title">Écoute la question et la réponse</div>
        <div className="card vq-model">
          <div lang="pt-PT" style={{ fontWeight: 700 }}>
            {ph.q} {!noAudio && <AudioButton text={ph.q!} />}
          </div>
          <div lang="pt-PT" className="vq-answer">
            {before}
            <b className="vq-form">{ph.ans}</b>
            {after} {!noAudio && <AudioButton text={ph.a!} />}
          </div>
          <div className="small muted">{ph.gloss}</div>
          <MiniRow v={v} tense={item.tense} person={item.person} />
        </div>
        <button className="btn block" style={{ marginTop: 'auto' }} data-correct={TEST ? 'true' : undefined} onClick={() => setStudying(false)}>
          À moi
        </button>
      </div>
    )

  return (
    <div className="vq">
      <div className="ex-label">Réponds</div>
      <div className="ex-title">{mode === 'choice' ? 'Complète la réponse' : 'Réponds à voix haute'}</div>
      {question}

      {!revealed && mode === 'mic' && (
        <>
          <button className={`mic${listening ? ' on' : ''}`} onClick={listening ? stopListening : listen} aria-label={listening ? 'J’ai fini de parler' : 'Répondre au micro'}>
            {listening ? '■' : <IconMic />}
          </button>
          <p className="muted small" style={{ textAlign: 'center' }}>
            {listening ? 'Je t’écoute…' : 'Touche le micro et réponds par une phrase (Sim, …)'}
          </p>
          {hint && (
            <div className="notice info drill-hint" role="status">
              {hint}
            </div>
          )}
          {TEST && (
            <button className="btn ghost small" data-correct="true" onClick={() => finish({ grade: Rating.Good, ok: true, ms: 1000, given: ph.ans, mode: 'micro' })}>
              (test) juste
            </button>
          )}
        </>
      )}

      {!revealed && mode === 'self' && (
        <>
          {fallback && <div className="notice">{fallback}</div>}
          <button className="btn block" style={{ marginTop: 12 }} onClick={() => setRevealed(true)}>
            Voir la réponse
          </button>
          {sttSupported() && fallback && (
            <button className="btn ghost small" style={{ marginTop: 8 }} onClick={() => setMode('mic')}>
              Réessayer avec le micro
            </button>
          )}
        </>
      )}

      {mode === 'choice' && (
        <div className="card" style={{ marginTop: 8 }}>
          <div className="sentence" lang="pt-PT">
            {before}
            <span className={`gap${picked ? ' filled' : ''}`}>{picked ?? ' '}</span>
            {after}
          </div>
          <div className="choices" role="group" aria-label="Formes possibles" style={{ marginTop: 10 }}>
            {choices.map((c) => {
              let cls = 'choice'
              if (picked) {
                if (c === ph.ans) cls += ' right'
                else if (c === picked) cls += ' wrong shake'
              }
              return (
                <button key={c} className={cls} lang="pt-PT" disabled={!!picked} onClick={() => choose(c)} data-correct={TEST && !picked && c === ph.ans ? 'true' : undefined}>
                  {c}
                </button>
              )
            })}
          </div>
        </div>
      )}

      {revealed && (
        <div className="card" style={{ marginTop: 10 }}>
          {result && (
            <div className={`notice ${result.ok ? 'ok' : 'err'}`} style={{ marginBottom: 8 }}>
              {result.ok ? (tries ? 'Corrigé tout seul : bravo.' : 'Exact !') : hint ?? 'Voici la bonne réponse.'}
            </div>
          )}
          <div className="drill-answer phrase row" style={{ justifyContent: 'center', gap: 10 }}>
            <span lang="pt-PT">
              {before}
              <b className="vq-form">{ph.ans}</b>
              {after}
            </span>
            <AudioButton text={ph.a!} />
          </div>
          <div className="small muted" style={{ textAlign: 'center', marginTop: 6 }}>
            {item.inf} · {shortTense(item.tense)}
          </div>
          <MiniRow v={v} tense={item.tense} person={item.person} />
        </div>
      )}

      {revealed && !result && (
        <div className="choices say-grade" style={{ marginTop: 12 }}>
          <button className="choice" data-correct={TEST ? 'true' : undefined} onClick={() => onDone({ grade: Rating.Good, ok: true, ms: Date.now() - t0.current, given: 'je savais', mode: 'auto' })}>
            <Drawn name="ok" className="ic" />Je savais
          </button>
          <button className="choice" onClick={() => onDone({ grade: Rating.Hard, ok: true, ms: Date.now() - t0.current, given: 'presque', mode: 'auto' })}>
            <Drawn name="almost" className="ic" />Presque
          </button>
          <button className="choice" onClick={() => onDone({ grade: Rating.Again, ok: false, ms: Date.now() - t0.current, given: 'raté', mode: 'auto' })}>
            <Drawn name="ko" className="ic" />Raté
          </button>
        </div>
      )}
      {result && (
        <button className="btn block" style={{ marginTop: 12 }} data-correct={TEST ? 'true' : undefined} onClick={() => onDone(result)}>
          Continuer
        </button>
      )}

      {!revealed && (
        <div className="row vq-skip" style={{ marginTop: 'auto', paddingTop: 16, gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
          {!noAudio && (
            <button className="btn ghost small" onClick={noListen}>
              Je ne peux pas écouter
            </button>
          )}
          {mode !== 'choice' && (
            <button className="btn ghost small" onClick={noSpeak}>
              Je ne peux pas parler
            </button>
          )}
        </div>
      )}
    </div>
  )
}
