// Écouter d'abord (core/storyCycle.ts) : une histoire pas encore lue s'écoute avant de se lire.
// Écoute sans texte → de quoi ça parle → mots entendus → dictée d'une phrase → texte révélé.
// Rien n'est sanctionné ; « Je ne peux pas écouter » mène tout de suite au texte.
import { useMemo, useRef, useState } from 'react'
import type { Story } from '../core/stories'
import { checkDictation, dictationIndex, gistChoices, heardChips, type DictationWord } from '../core/storyCycle'
import { mulberry32 } from '../core/rng'
import { stop as stopAudio } from '../platform/tts'
import { pause } from '../platform/pause'
import { sfx } from '../platform/feedback'
import { AudioButton, useSpeak } from './Audio'
import { Sardi } from './Sardi'
import { Drawn } from './Drawn'
import { IconSnail } from './icons'
import { useApp } from './context'

const TEST = typeof window !== 'undefined' && !!(window as unknown as { __FALA_TEST__?: boolean }).__FALA_TEST__

type Phase = 'listen' | 'gist' | 'words' | 'dictee'
const STEPS: Phase[] = ['listen', 'gist', 'words', 'dictee']

export function StoryCycle({ story, all, onDone }: { story: Story; all: Story[]; onDone: (score: { ok: number; total: number }) => void }) {
  const { settings } = useApp()
  const say = useSpeak()
  const rng = useMemo(() => mulberry32(story.order * 7919 + 13), [story.order])
  const gist = useMemo(() => gistChoices(story, all, rng), [story, all, rng])
  const chips = useMemo(() => heardChips(story, all, rng), [story, all, rng])
  const dIndex = useMemo(() => dictationIndex(story), [story])
  const dSentence = story.sentences[dIndex].pt

  const [phase, setPhase] = useState<Phase>('listen')
  const [playing, setPlaying] = useState(false)
  const [listened, setListened] = useState(false)
  const [slow, setSlow] = useState(false)
  const [gistPick, setGistPick] = useState<string | null>(null)
  const [sel, setSel] = useState<Set<string>>(new Set())
  const [checked, setChecked] = useState(false)
  const [typed, setTyped] = useState('')
  const [dict, setDict] = useState<DictationWord[] | null>(null)
  const score = useRef({ ok: 0, total: 0 })
  const run = useRef(0)

  const stop = () => {
    run.current++
    stopAudio()
    setPlaying(false)
  }
  const playAll = async () => {
    const id = ++run.current
    stopAudio()
    setPlaying(true)
    for (const s of story.sentences) {
      try {
        await say(s.pt, slow)
      } catch {
        /* phrase sans voix : on passe */
      }
      if (run.current !== id) return
      await new Promise((r) => setTimeout(r, slow ? 450 : 250))
      if (run.current !== id) return
    }
    setPlaying(false)
    setListened(true)
  }
  const go = (p: Phase | 'done') => {
    stop()
    if (p === 'done') onDone(score.current)
    else setPhase(p)
  }
  const noListen = () => {
    pause('audio')
    stop()
    onDone(score.current)
  }
  const feedback = (ok: boolean) => {
    score.current.total++
    if (ok) score.current.ok++
    if (settings.sound) {
      if (ok) sfx.correct()
      else sfx.wrong()
    }
  }

  const k = STEPS.indexOf(phase)
  return (
    <div className="story-cycle">
      <div className="story-head">
        <Sardi size={64} talk={playing} />
        <div>
          <div className="ex-label">Écouter d’abord · {k + 1} / {STEPS.length}</div>
          <h1 lang="pt-PT">{story.title}</h1>
        </div>
      </div>

      {phase === 'listen' && (
        <>
          <div className="ex-title">Écoute l’histoire sans le texte.</div>
          <div className="story-controls" style={{ justifyContent: 'center' }}>
            <button className={`btn${playing ? ' ghost' : ''}`} onClick={() => (playing ? stop() : void playAll())}>
              <Drawn name={playing ? 'close' : 'play'} size={22} className="ic" />
              {playing ? 'Arrêter' : listened ? 'Réécouter' : 'Écouter'}
            </button>
            <button
              type="button"
              className={`chip story-slow${slow ? ' on' : ''}`}
              aria-pressed={slow}
              aria-label="Lecture lente"
              onClick={() => {
                setSlow((v) => !v)
                if (playing) stop()
              }}
            >
              <IconSnail />
            </button>
          </div>
          <div className="cycle-foot">
            <button className="btn block" disabled={!listened && !TEST} onClick={() => go('gist')}>
              Continuer
            </button>
            <button className="btn ghost small" onClick={noListen}>
              Je ne peux pas écouter
            </button>
          </div>
        </>
      )}

      {phase === 'gist' && (
        <>
          <div className="ex-title">De quoi parle l’histoire ?</div>
          <div className={`ear-choices listen-choices${gistPick ? ' done' : ''}`} role="group" aria-label="Sujet de l’histoire">
            {gist.map((t) => {
              let cls = 'choice'
              if (gistPick) {
                if (t === story.titleFr) cls += ' right'
                else if (t === gistPick) cls += ' wrong shake'
              }
              return (
                <button
                  key={t}
                  className={cls}
                  disabled={!!gistPick}
                  data-correct={TEST && !gistPick && t === story.titleFr ? 'true' : undefined}
                  onClick={() => {
                    setGistPick(t)
                    feedback(t === story.titleFr)
                  }}
                >
                  {t}
                </button>
              )
            })}
          </div>
          {gistPick && (
            <div className="cycle-foot">
              <button className="btn block" onClick={() => go(chips ? 'words' : 'dictee')}>
                Continuer
              </button>
            </div>
          )}
        </>
      )}

      {phase === 'words' && chips && (
        <>
          <div className="ex-title">Touche les mots que tu as entendus.</div>
          <div className="story-controls" style={{ justifyContent: 'center' }}>
            <button className={`btn ghost small`} onClick={() => (playing ? stop() : void playAll())}>
              <Drawn name={playing ? 'close' : 'play'} size={20} className="ic" />
              {playing ? 'Arrêter' : 'Réécouter'}
            </button>
          </div>
          <div className="heard-chips" role="group" aria-label="Mots entendus">
            {chips.map((c) => {
              const on = sel.has(c.w)
              let cls = 'chip heard-chip'
              if (on) cls += ' on'
              if (checked) cls += c.inStory ? (on ? ' right' : ' missed') : on ? ' wrong' : ' trap'
              return (
                <button
                  key={c.w}
                  lang="pt-PT"
                  className={cls}
                  aria-pressed={on}
                  disabled={checked}
                  data-correct={TEST && c.inStory ? 'true' : undefined}
                  onClick={() =>
                    setSel((s) => {
                      const n = new Set(s)
                      if (n.has(c.w)) n.delete(c.w)
                      else n.add(c.w)
                      return n
                    })
                  }
                >
                  {c.w}
                </button>
              )
            })}
          </div>
          {checked && (
            <p className="small muted" role="status">
              {chips.filter((c) => c.inStory === sel.has(c.w)).length} / {chips.length} · les mots barrés n’étaient pas dans l’histoire.
            </p>
          )}
          <div className="cycle-foot">
            {checked ? (
              <button className="btn block" onClick={() => go('dictee')}>
                Continuer
              </button>
            ) : (
              <button
                className="btn block"
                onClick={() => {
                  stop()
                  setChecked(true)
                  feedback(chips.every((c) => c.inStory === sel.has(c.w)))
                }}
              >
                Vérifier
              </button>
            )}
          </div>
        </>
      )}

      {phase === 'dictee' && (
        <>
          <div className="ex-title">Écris la phrase que tu entends.</div>
          <div className="row" style={{ gap: 12, justifyContent: 'center', alignItems: 'center', margin: '6px 0 12px' }}>
            <AudioButton text={dSentence} big />
            <AudioButton text={dSentence} slow />
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (dict || !typed.trim()) return
              const r = checkDictation(typed, dSentence)
              setDict(r.words)
              feedback(r.ratio >= 0.8)
            }}
          >
            <input
              className="text-input"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              placeholder="La phrase en portugais"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              lang="pt-PT"
              disabled={!!dict}
              aria-label="La phrase entendue"
              data-answer={TEST ? dSentence : undefined}
            />
            {dict ? (
              <>
                <p className="dictee-fix" lang="pt-PT" role="status">
                  {dict.map((w, i) => (
                    <span key={i} className={w.ok ? 'd-ok' : 'd-ko'}>
                      {w.t}{' '}
                    </span>
                  ))}
                </p>
                <div className="cycle-foot">
                  <button type="button" className="btn block" onClick={() => go('done')}>
                    Voir le texte
                  </button>
                </div>
              </>
            ) : (
              <div className="cycle-foot">
                <button type="submit" className="btn block" disabled={!typed.trim()}>
                  Vérifier
                </button>
                <button type="button" className="btn ghost small" onClick={() => go('done')}>
                  Passer
                </button>
              </div>
            )}
          </form>
        </>
      )}
    </div>
  )
}
