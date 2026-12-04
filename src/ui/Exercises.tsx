import { useEffect, useMemo, useRef, useState } from 'react'
import type { Exercise } from '../core/exercises'
import type { Item } from '../core/types'
import { compareSpeech, matchAnswer, normalize, type MatchQuality, type SpeechResult } from '../core/text'
import { shuffle, mulberry32 } from '../core/rng'
import { listenOnce, sttSupported, cancelListening, stopListening } from '../platform/stt'
import { recorderSupported, startRecording } from '../platform/recorder'
import { PtText } from './PtText'
import { TutorButton } from './Tutor'
import { SentenceVerbs, TenseHint, verbOf } from './Verbs'
import { AudioButton, AudioPair, useSpeak } from './Audio'
import { IconMic, IconPlay } from './icons'
import { HapticTap } from './Haptic'
import { Lottie } from './Lottie'
import { useApp } from './context'
import { sfx } from '../platform/feedback'
import { setEasy } from '../data/repo'

/** Marqueurs pour les tests automatisés de bout en bout (jamais actifs en usage normal). */
const TEST = typeof window !== 'undefined' && !!(window as unknown as { __FALA_TEST__?: boolean }).__FALA_TEST__

export interface Result {
  correct: boolean
  given?: string
  quality?: MatchQuality
  speech?: SpeechResult
  /** Auto-évaluation (repli sans reconnaissance vocale). */
  selfAssessed?: boolean
  /** Temps imposé pour la note FSRS (« Presque » = réponse lente). */
  ms?: number
}

const TYPE_LABEL: Record<string, string> = {
  pt2fr: 'Reconnaître',
  fr2pt: 'Retrouver le mot',
  listen: 'Écoute',
  cloze: 'Dans une phrase',
  conj: 'Conjugaison',
  order: 'Construire la phrase',
  speak: 'À l’oral',
  say: 'De mémoire',
  type: 'Écrire',
}

// ---------------- Fiche découverte ----------------

export function IntroCard({ item, reminder, onNext }: { item: Item; reminder?: boolean; onNext: () => void }) {
  const say = useSpeak()
  const nextBtn = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    // Focus clavier sans faire défiler (petits écrans).
    nextBtn.current?.focus({ preventScroll: true })
    window.scrollTo(0, 0)
  }, [item.id])
  useEffect(() => {
    // Tentative de lecture automatique (peut être bloquée par iOS sans toucher).
    const t = setTimeout(() => void say(item.pt).catch(() => undefined), 250)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.id])
  return (
    <>
      <div className="ex-label">{reminder ? 'Rappel' : 'Nouveau mot'}</div>
      <div className="learn-card" style={{ marginTop: 10 }}>
        <div className="top">
          <div className="row spread">
            <span className="badge soft">{item.level}</span>
            <span className="row" style={{ gap: 8 }}>
              <span className="muted small">{item.themes.find((t) => t !== 'ma liste') ?? ''}</span>
              <TutorButton context={itemContext(item, 'Nouveau mot (fiche de découverte)')} />
            </span>
          </div>
          <div style={{ fontSize: 22, fontWeight: 800, marginTop: 8 }}>{item.fr}</div>
        </div>
        <div className="pt">
          <div className="prompt-word" lang="pt-PT">
            {item.pt}
          </div>
          {item.alt?.length ? <div className="small" style={{ opacity: 0.85, marginTop: 4 }}>Aussi : {item.alt.join(', ')}</div> : null}
          <div className="row" style={{ marginTop: 12, gap: 8 }}>
            <AudioButton text={item.pt} label="Écouter" />
            <AudioButton text={item.pt} slow label="Lentement" />
          </div>
        </div>
        <div className="example">
          <PtText text={item.ex.pt} style={{ fontSize: 19, fontWeight: 700, display: 'block' }} />
          <div className="small muted" style={{ marginTop: 2 }}>Touche un mot pour sa traduction.</div>
          <div className="muted" style={{ marginTop: 4 }}>
            {item.ex.fr}
          </div>
          <div style={{ marginTop: 10 }}>
            <AudioPair text={item.ex.pt} />
          </div>
          <SentenceVerbs text={item.ex.pt} prefer={verbOf(item)} />
        </div>
        {item.note && (isFalseFriend(item.note) ? <div className="note faux-ami">⚠️ {item.note}</div> : <div className="note">💡 {item.note}</div>)}
      </div>
      <div style={{ marginTop: 'auto', paddingTop: 16 }}>
        <button className="btn block" onClick={onNext} ref={nextBtn}>
          {reminder ? 'C’est noté' : 'J’ai compris'}
        </button>
      </div>
    </>
  )
}

// ---------------- Choix multiples ----------------

export function ChoiceExercise({ ex, locked, onResult }: { ex: Exercise; locked: boolean; onResult: (r: Result) => void }) {
  const [picked, setPicked] = useState<string | null>(null)
  const say = useSpeak()
  useEffect(() => {
    setPicked(null)
    if (ex.type === 'listen' && ex.audio) {
      const t = setTimeout(() => void say(ex.audio!).catch(() => undefined), 200)
      return () => clearTimeout(t)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ex])

  const choose = (c: string) => {
    if (locked || picked) return
    setPicked(c)
    onResult({ correct: c === ex.answer, given: c })
  }

  const filled = picked && ex.sentence
  return (
    <>
      <div className="ex-label">{TYPE_LABEL[ex.type]}</div>
      <div className="ex-title">{ex.prompt}</div>

      {ex.type === 'pt2fr' && (
        <div className="row" style={{ alignItems: 'center' }}>
          <AudioButton text={ex.item.pt} />
          <div className="prompt-word" lang="pt-PT">
            {ex.item.pt}
          </div>
        </div>
      )}
      {ex.type === 'fr2pt' && <div className="prompt-word">{ex.item.fr}</div>}
      {ex.type === 'listen' && ex.audio && (
        <div className="row" style={{ justifyContent: 'center', gap: 16, margin: '8px 0' }}>
          <AudioButton text={ex.audio} big />
          <AudioButton text={ex.audio} slow />
        </div>
      )}
      {ex.sentence && (
        <div className="card">
          <div className="sentence" lang="pt-PT">
            {ex.sentence.before}
            <span className={`gap${filled ? ' filled' : ''}`}>{filled ? picked : ' '}</span>
            {ex.sentence.after}
          </div>
          <div className="muted" style={{ marginTop: 8 }}>
            {ex.sentence.fr}
          </div>
          {ex.type === 'conj' && ex.item.tense && (
            <>
              <div className="badge soft" style={{ marginTop: 8 }}>{ex.item.tense}</div>
              <TenseHint tense={ex.item.tense} />
            </>
          )}
        </div>
      )}

      <div className="choices" role="group" aria-label="Réponses possibles">
        {ex.choices!.map((c) => {
          let cls = 'choice'
          if (picked) {
            if (c === ex.answer) cls += ' right'
            else if (c === picked) cls += ' wrong shake'
          }
          return (
            <HapticTap key={c} onTap={() => choose(c)} disabled={!!picked || locked}>
              <button className={cls} style={{ width: '100%' }} onClick={() => choose(c)} disabled={!!picked || locked} lang={ex.type === 'pt2fr' ? 'fr' : 'pt-PT'} data-correct={TEST && c === ex.answer ? 'true' : undefined}>
                {c}
              </button>
            </HapticTap>
          )
        })}
      </div>
    </>
  )
}

// ---------------- Remettre dans l'ordre ----------------

export function OrderExercise({ ex, locked, onResult }: { ex: Exercise; locked: boolean; onResult: (r: Result) => void }) {
  const tiles = ex.tiles!
  const [placed, setPlaced] = useState<number[]>([])
  const [checked, setChecked] = useState<boolean | null>(null)
  useEffect(() => {
    setPlaced([])
    setChecked(null)
  }, [ex])
  const check = () => {
    const given = placed.map((i) => tiles[i]).join(' ')
    const ok = normalize(given) === normalize(ex.answer)
    setChecked(ok)
    onResult({ correct: ok, given })
  }
  return (
    <>
      <div className="ex-label">{TYPE_LABEL.order}</div>
      <div className="ex-title">Traduis : « {ex.item.ex.fr} »</div>
      <div className={`answer-line${checked === false ? ' shake' : ''}`} aria-live="polite" data-answer={TEST ? ex.answer : undefined}>
        {placed.map((i) => (
          <button key={i} className="tile" onClick={() => !locked && checked === null && setPlaced(placed.filter((p) => p !== i))}>
            {tiles[i]}
          </button>
        ))}
      </div>
      <div className="tiles" style={{ marginTop: 18 }}>
        {tiles.map((t, i) => (
          <button
            key={i}
            className={`tile${placed.includes(i) ? ' used' : ''}`}
            onClick={() => !locked && checked === null && !placed.includes(i) && setPlaced([...placed, i])}
            aria-hidden={placed.includes(i)}
          >
            {t}
          </button>
        ))}
      </div>
      <div style={{ marginTop: 'auto', paddingTop: 16 }}>
        <button className="btn block" disabled={placed.length !== tiles.length || checked !== null || locked} onClick={check}>
          Vérifier
        </button>
      </div>
    </>
  )
}

// ---------------- Écrire (rare) ----------------

const ACCENTS = ['ã', 'õ', 'á', 'à', 'â', 'é', 'ê', 'í', 'ó', 'ô', 'ú', 'ç']

export function TypeExercise({ ex, locked, onResult }: { ex: Exercise; locked: boolean; onResult: (r: Result) => void }) {
  const [value, setValue] = useState('')
  const [done, setDone] = useState(false)
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => {
    setValue('')
    setDone(false)
  }, [ex])
  const check = () => {
    if (!value.trim()) return
    const m = matchAnswer(value, ex.accepted, ex.others)
    setDone(true)
    onResult({ correct: m.ok, given: value, quality: m.quality })
  }
  return (
    <>
      <div className="ex-label">{TYPE_LABEL.type}</div>
      <div className="ex-title">{ex.prompt}</div>
      <div className="prompt-word" style={{ marginBottom: 16 }}>
        {ex.item.fr}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          check()
        }}
      >
        <input
          ref={ref}
          className="text-input"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="Ta réponse en portugais"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          lang="pt-PT"
          disabled={done || locked}
          aria-label="Ta réponse en portugais"
          data-answer={TEST ? ex.item.pt : undefined}
        />
        <div className="accent-keys">
          {ACCENTS.map((a) => (
            <button
              type="button"
              key={a}
              onClick={() => {
                setValue((v) => v + a)
                ref.current?.focus()
              }}
              disabled={done || locked}
            >
              {a}
            </button>
          ))}
        </div>
      </form>
      <div style={{ marginTop: 'auto', paddingTop: 16 }}>
        <button className="btn block" disabled={!value.trim() || done || locked} onClick={check}>
          Vérifier
        </button>
      </div>
    </>
  )
}

// ---------------- Parler ----------------

type SpeakPhase = 'idle' | 'listening' | 'recording' | 'recorded' | 'result'

export function SpeakExercise({
  ex,
  locked,
  onResult,
  onSkip,
  showWord,
}: {
  ex: Exercise
  locked: boolean
  onResult: (r: Result) => void
  onSkip: () => void
  /** Afficher le mot portugais (mot récent) ou seulement le français. */
  showWord: boolean
}) {
  const [phase, setPhase] = useState<SpeakPhase>('idle')
  const [hint, setHint] = useState(showWord)
  const [fallback, setFallback] = useState<string | null>(sttSupported() ? null : 'Ton navigateur ne propose pas la reconnaissance vocale.')
  const [recUrl, setRecUrl] = useState<string | null>(null)
  const recorder = useRef<{ stop: () => Promise<string> } | null>(null)

  useEffect(() => {
    setPhase('idle')
    setHint(showWord)
    setRecUrl(null)
    return () => cancelListening()
  }, [ex, showWord])

  const listen = async () => {
    setPhase('listening')
    const out = await listenOnce({ timeoutMs: 10000, accept: (t) => compareSpeech(t, ex.accepted).score >= 1 })
    if (out.kind === 'result') {
      const res = compareSpeech(out.transcripts, ex.accepted)
      setPhase('result')
      onResult({ correct: res.ok, given: out.transcripts[0], speech: res })
      return
    }
    setPhase('idle')
    if (out.kind === 'nothing') setFallback('Je n’ai rien entendu. Réessaie en parlant juste après avoir touché le micro, ou enregistre-toi ci-dessous.')
    else if (out.kind === 'timeout')
      setFallback('La reconnaissance vocale de l’iPhone n’a rien renvoyé (problème connu d’iOS). Utilise l’enregistrement ci-dessous.')
    else if (out.kind === 'offline')
      setFallback('Sans réseau, la reconnaissance vocale de l’iPhone ne répond pas ici. Enregistre-toi ci-dessous : tu réécoutes ta voix puis le modèle, et tu juges.')
    else if (out.kind === 'denied')
      setFallback('Micro ou dictée refusés. Active la dictée (Réglages > Général > Clavier) et autorise le micro, ou utilise l’enregistrement.')
    else setFallback('La reconnaissance vocale n’est pas disponible ici. Utilise l’enregistrement ci-dessous.')
  }

  const record = async () => {
    try {
      recorder.current = await startRecording()
      setPhase('recording')
    } catch {
      setFallback('Impossible d’accéder au micro. Tu peux passer cet exercice.')
    }
  }
  const stopRecord = async () => {
    if (!recorder.current) return
    const url = await recorder.current.stop()
    recorder.current = null
    setRecUrl(url)
    setPhase('recorded')
  }

  return (
    <>
      <div className="ex-label">{TYPE_LABEL.speak}</div>
      <div className="ex-title">Dis en portugais :</div>
      <div className="prompt-word">{ex.item.fr}</div>
      <div style={{ minHeight: 48, marginTop: 8 }}>
        {hint ? (
          <div className="row">
            <span style={{ fontSize: 22, fontWeight: 800 }} lang="pt-PT">
              {ex.item.pt}
            </span>
            <AudioButton text={ex.item.pt} />
          </div>
        ) : (
          <button className="btn ghost small" onClick={() => setHint(true)}>
            Voir le mot
          </button>
        )}
      </div>

      {!fallback && (
        <>
          <button
            className={`mic${phase === 'listening' ? ' on' : ''}`}
            onClick={phase === 'listening' ? stopListening : listen}
            disabled={(phase !== 'idle' && phase !== 'listening') || locked}
            aria-label={phase === 'listening' ? 'J’ai fini de parler' : 'Parler'}
          >
            {phase === 'listening' ? '■' : <IconMic />}
          </button>
          <p className="muted small" style={{ textAlign: 'center' }}>
            {phase === 'listening' ? 'Je t’écoute… je valide dès que tu as fini' : 'Touche le micro puis parle'}
          </p>
        </>
      )}

      {fallback && (
        <div className="stack" style={{ marginTop: 8 }}>
          <div className="notice">{fallback}</div>
          {recorderSupported() ? (
            <>
              <p className="small muted" style={{ margin: 0 }}>
                Enregistre-toi, réécoute ta voix puis le modèle, et juge toi-même. Ce n’est pas une note automatique.
              </p>
              <div className="row" style={{ justifyContent: 'center' }}>
                {phase !== 'recording' ? (
                  <button className="mic" onClick={record} disabled={locked} aria-label="Enregistrer ma voix">
                    <IconMic />
                  </button>
                ) : (
                  <button className="mic on" onClick={stopRecord} aria-label="Arrêter l’enregistrement">
                    ■
                  </button>
                )}
              </div>
              {recUrl && (
                <div className="row" style={{ justifyContent: 'center', gap: 10 }}>
                  <button className="audio-btn" onClick={() => void new Audio(recUrl).play()}>
                    <IconPlay /> Ma voix
                  </button>
                  <AudioButton text={ex.item.pt} label="Modèle" />
                </div>
              )}
              {phase === 'recorded' && !locked && (
                <div className="row" style={{ gap: 10 }}>
                  <button className="btn coral" style={{ flex: 1 }} onClick={() => onResult({ correct: false, selfAssessed: true })}>
                    Pas encore
                  </button>
                  <button className="btn mint" style={{ flex: 1 }} onClick={() => onResult({ correct: true, selfAssessed: true })}>
                    Ça ressemble
                  </button>
                </div>
              )}
            </>
          ) : null}
          {sttSupported() && phase === 'idle' && (
            <button className="btn ghost small" onClick={() => setFallback(null)}>
              Réessayer la reconnaissance vocale
            </button>
          )}
        </div>
      )}

      <div style={{ marginTop: 'auto', paddingTop: 16 }}>
        {!locked && (
          <button className="btn ghost block" onClick={onSkip}>
            Je ne peux pas parler maintenant
          </button>
        )}
      </div>
    </>
  )
}

// ---------------- Associer ----------------

export function MatchExercise({ items, onDone }: { items: Item[]; onDone: (errors: Map<string, number>) => void }) {
  const rng = useMemo(() => mulberry32(items.map((i) => i.id).join('').length * 7919 + items.length), [items])
  const left = useMemo(() => shuffle(items, rng), [items, rng])
  const right = useMemo(() => shuffle(items, rng), [items, rng])
  const [selL, setSelL] = useState<string | null>(null)
  const [selR, setSelR] = useState<string | null>(null)
  const [gone, setGone] = useState<Set<string>>(new Set())
  const [wrong, setWrong] = useState<string | null>(null)
  const errors = useRef(new Map<string, number>())
  const { settings } = useApp()
  // Le son part dans le toucher lui-même (iPhone refuse de jouer un son plus tard).
  const pairSound = (l: string | null, r: string | null) => {
    if (settings.sound && l && r && l === r) sfx.pair(gone.size)
  }
  const tapL = (id: string) => {
    if (wrong) return
    pairSound(id, selR)
    setSelL(id)
  }
  const tapR = (id: string) => {
    if (wrong) return
    pairSound(selL, id)
    setSelR(id)
  }

  useEffect(() => {
    if (!selL || !selR) return
    if (selL === selR) {
      const next = new Set(gone).add(selL)
      setGone(next)
      setSelL(null)
      setSelR(null)
      if (next.size === items.length) setTimeout(() => onDone(errors.current), 250)
    } else {
      errors.current.set(selL, (errors.current.get(selL) ?? 0) + 1)
      setWrong(selL + '|' + selR)
      setTimeout(() => {
        setWrong(null)
        setSelL(null)
        setSelR(null)
      }, 350)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selL, selR])

  const cls = (id: string, side: 'l' | 'r') => {
    let c = 'choice'
    if (gone.has(id)) c += ' right gone'
    else if ((side === 'l' ? selL : selR) === id) c += wrong ? ' wrong shake' : ' selected'
    return c
  }

  return (
    <>
      <div className="ex-label">Associer</div>
      <div className="ex-title">Relie chaque mot à sa traduction</div>
      <div className="match-grid">
        <div className="stack">
          {left.map((i) => (
            <HapticTap key={i.id} onTap={() => tapL(i.id)} disabled={gone.has(i.id)}>
              <button className={cls(i.id, 'l')} onClick={() => tapL(i.id)} lang="pt-PT" style={{ width: '100%' }}>
                {i.pt}
              </button>
            </HapticTap>
          ))}
        </div>
        <div className="stack">
          {right.map((i) => (
            <HapticTap key={i.id} onTap={() => tapR(i.id)} disabled={gone.has(i.id)}>
              <button className={cls(i.id, 'r')} onClick={() => tapR(i.id)} style={{ width: '100%' }}>
                {i.fr}
              </button>
            </HapticTap>
          ))}
        </div>
      </div>
    </>
  )
}

// ---------------- Feuille de résultat ----------------

const PRAISE = ['Bien joué !', 'Exato !', 'Muito bem !', 'Parfait !', 'Isso mesmo !', 'Top !']

export function FeedbackSheet({ ex, result, onNext }: { ex: Exercise; result: Result; onNext: () => void }) {
  const praise = useMemo(() => PRAISE[Math.floor(Math.random() * PRAISE.length)], [])
  const btn = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    btn.current?.focus()
  }, [])
  const ok = result.correct
  const [easy, setEasyState] = useState(false)
  const toggleEasy = () => {
    void setEasy(ex.item.id, !easy)
    setEasyState(!easy)
  }
  const showPt = ex.type === 'pt2fr' ? ex.item.pt : ex.type === 'cloze' || ex.type === 'conj' || ex.type === 'order' ? ex.item.ex.pt : ex.item.pt
  return (
    <div className={`sheet ${ok ? 'ok' : 'ko'}`} role="status" aria-live="assertive">
      <div className="sheet-inner">
        <div className="row spread">
          <h3>
          {ok ? <Lottie name="star" size={46} className="sheet-icon" /> : <span className="sheet-icon ko" aria-hidden>✕</span>}
          {ok ? praise : 'Pas tout à fait'}
        </h3>
          <TutorButton context={`${itemContext(ex.item, 'Correction d’un exercice')}\nRéponse attendue : ${ex.answer}\nRéponse de l’élève : ${result.given ?? '(choix)'} (${ok ? 'juste' : 'fausse'})`} label="Pourquoi ?" />
        </div>
        {ok && (result.quality === 'accents' || result.quality === 'typo') && (
          <div>
            {result.quality === 'accents' ? 'Compté juste, attention aux accents' : 'Compté juste, petite faute'} : <b lang="pt-PT">{ex.answer}</b>
            {result.given && <div className="small">Tu as écrit : {result.given}</div>}
          </div>
        )}
        {result.speech && (
          <div style={{ marginBottom: 4 }}>
            <div className="small">J’ai compris : « {result.given} »</div>
            <div style={{ fontSize: 19, marginTop: 2 }} lang="pt-PT">
              {result.speech.words.map((w, i) => (
                <span key={i} className={w.found ? 'word-ok' : 'word-ko'}>
                  {w.word}{' '}
                </span>
              ))}
            </div>
            <div className="small">
              {result.speech.ok
                ? 'Les mots attendus ont été reconnus. (La reconnaissance vérifie les mots, pas l’accent.)'
                : 'Les mots soulignés n’ont pas été reconnus. Réécoute le modèle et réessaie plus tard.'}
            </div>
          </div>
        )}
        {!ok && !result.speech && (
          <div>
            Bonne réponse : <b lang="pt-PT">{ex.answer}</b>
          </div>
        )}
        <div className="row" style={{ marginTop: 8, gap: 8, alignItems: 'center' }}>
          <AudioButton text={showPt} />
          <div>
            <PtText text={showPt} style={{ fontWeight: 700, display: 'block' }} />
            <div className="small">{showPt === ex.item.pt ? ex.item.fr : ex.item.ex.fr}</div>
            {showPt !== ex.item.pt && <SentenceVerbs text={showPt} prefer={verbOf(ex.item)} />}
          </div>
        </div>
        {ok && (
          <button className="linkish small" onClick={toggleEasy}>
            {easy ? 'Écarté : il ne reviendra plus (annuler)' : 'Trop facile ? Ne plus me proposer ce mot'}
          </button>
        )}
      </div>
      <div className="sheet-foot">
        <button ref={btn} className={`btn block ${ok ? 'mint' : 'coral'}`} onClick={onNext}>
          Continuer
        </button>
      </div>
    </div>
  )
}

export function Burst() {
  const colors = ['var(--mint)', 'var(--sun)', 'var(--blue)', 'var(--coral)', 'var(--violet)']
  const parts = useMemo(
    () =>
      Array.from({ length: 16 }, (_, i) => ({
        dx: `${Math.round((Math.random() - 0.5) * 320)}px`,
        dy: `${Math.round(-80 - Math.random() * 260)}px`,
        rot: `${Math.round(Math.random() * 540)}deg`,
        color: colors[i % colors.length],
      })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )
  return (
    <div className="burst" aria-hidden>
      {parts.map((p, i) => (
        <i key={i} style={{ background: p.color, ['--dx' as string]: p.dx, ['--dy' as string]: p.dy, ['--rot' as string]: p.rot }} />
      ))}
    </div>
  )
}

/** Description du mot affiché, envoyée au robot comme contexte. */
export function itemContext(item: Item, where: string): string {
  return [
    `${where}.`,
    `Mot : « ${item.pt} » = « ${item.fr} » (${item.kind}, niveau ${item.level}).`,
    item.alt?.length ? `Synonymes acceptés : ${item.alt.join(', ')}.` : '',
    item.tense ? `Temps : ${item.tense}.` : '',
    `Exemple : « ${item.ex.pt} » = « ${item.ex.fr} ».`,
    item.note ? `Note : ${item.note}` : '',
  ]
    .filter(Boolean)
    .join('\n')
}

// ---------------- Dis-le, puis vérifie ----------------

export function SayExercise({ ex, locked, onResult }: { ex: Exercise; locked: boolean; onResult: (r: Result) => void }) {
  const say = useSpeak()
  const [shown, setShown] = useState(false)
  useEffect(() => setShown(false), [ex])
  const reveal = () => {
    setShown(true)
    void say(ex.item.pt).catch(() => undefined)
  }
  return (
    <>
      <div className="ex-label">{TYPE_LABEL.say}</div>
      <div className="ex-title">Dis-le en portugais, à voix haute :</div>
      <div className="prompt-word">{ex.item.fr}</div>
      {!shown ? (
        <>
          <p className="muted small">Essaie vraiment de le dire avant de regarder : c’est ce qui fait retenir.</p>
          <button className="btn block" style={{ marginTop: 'auto' }} onClick={reveal}>
            Voir la réponse
          </button>
        </>
      ) : (
        <>
          <div className="card" style={{ marginTop: 8 }}>
            <div className="row" style={{ gap: 8 }}>
              <span style={{ fontSize: 24, fontWeight: 800 }} lang="pt-PT">
                {ex.item.pt}
              </span>
              <AudioPair text={ex.item.pt} />
            </div>
            {ex.item.alt?.length ? <div className="small muted">Aussi : {ex.item.alt.join(', ')}</div> : null}
            <PtText text={ex.item.ex.pt} style={{ display: 'block', marginTop: 8, fontWeight: 600 }} />
            <div className="small muted">{ex.item.ex.fr}</div>
          </div>
          <div className="ex-title" style={{ marginTop: 12 }}>
            Tu l’avais ?
          </div>
          <div className="choices say-grade">
            <button className="choice" disabled={locked} data-correct={TEST ? 'true' : undefined} onClick={() => onResult({ correct: true, given: 'je savais', selfAssessed: true })}>
              ✅ Je savais
            </button>
            <button className="choice" disabled={locked} onClick={() => onResult({ correct: true, given: 'presque', selfAssessed: true, ms: 15000 })}>
              🤏 Presque
            </button>
            <button className="choice" disabled={locked} onClick={() => onResult({ correct: false, given: 'raté', selfAssessed: true })}>
              ❌ Raté
            </button>
          </div>
        </>
      )}
    </>
  )
}

/** Les notes « Faux ami » sont affichées en avertissement. */
export function isFalseFriend(note?: string): boolean {
  return !!note && /^faux ami/i.test(note)
}
