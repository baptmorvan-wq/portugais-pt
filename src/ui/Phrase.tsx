// Exercice « Traduis en portugais » : une phrase française à traduire avec un mot déjà appris
// (règles et sources : core/phrase.ts). On l'écrit, ou on la dicte puis on relit et corrige le
// texte avant d'envoyer ; Sardi juge (toute traduction correcte en pt-PT est acceptée), donne un
// indice et un 2e essai si le mot révisé est faux, puis une correction minimale et une ligne.
import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { orderTiles, type Exercise } from '../core/exercises'
import {
  markPhraseSeen,
  PHRASE_GOOD_MS,
  PHRASE_HARD_MS,
  sameAsReference,
  seenPhrases,
  wordDiff,
  type PhraseSource,
  type PhraseVerdict,
} from '../core/phrase'
import { getAiKey, isNetworkError, isOffline, judgePhrase, makePhrase, PHRASE_TRANSCRIBE_PROMPT, transcribeAudio } from '../platform/ai'
import { recorderSupported, startDictation, type Dictation } from '../platform/recorder'
import { looksSpanish } from '../platform/liveTranscribe'
import { biasTranscripts, matchesExpected } from '../core/expectedSpeech'
import { cancelListening, listenOnce, stopListening, sttSupported } from '../platform/stt'
import { isPaused, pause } from '../platform/pause'
import { isNativeApp } from '../platform/native'
import { stop as stopAudio } from '../platform/tts'
import { AudioButton } from './Audio'
import { PtText } from './PtText'
import { IconMic } from './icons'
import { Drawn } from './Drawn'
import { OrderExercise, type Result } from './Exercises'

const TEST = typeof window !== 'undefined' && !!(window as unknown as { __FALA_TEST__?: boolean }).__FALA_TEST__
const ACCENTS = ['ã', 'õ', 'á', 'à', 'â', 'é', 'ê', 'í', 'ó', 'ô', 'ú', 'ç']

/** Ce que la correction affiche, une fois l'exercice fini. */
export interface PhraseFeedback {
  src: PhraseSource
  given: string
  verdict?: PhraseVerdict
  /** Indice reçu avant le 2e essai. */
  hint?: string
  /** « Je ne sais pas » : la phrase a été remise dans l'ordre avec des mots à glisser. */
  tiles?: boolean
}

type Phase = 'loading' | 'write' | 'judging' | 'self' | 'tiles'
type Voice = 'idle' | 'rec' | 'stt'

/**
 * `fits` : la phrase portugaise n'a que des mots appris. `known` : ces mots, donnés à Sardi pour
 * inventer une phrase. `onUnavailable` : aucune phrase possible sans mot jamais vu, un autre
 * exercice prend la place.
 */
export function PhraseExercise({
  ex,
  locked,
  onResult,
  fits,
  known,
  onUnavailable,
}: {
  ex: Exercise
  locked: boolean
  onResult: (r: Result) => void
  fits: (pt: string) => boolean
  known: () => string[]
  onUnavailable: () => void
}) {
  const item = ex.item
  const [src, setSrc] = useState<PhraseSource | null>(null)
  const [phase, setPhase] = useState<Phase>('loading')
  const [value, setValue] = useState('')
  const valueRef = useRef(value)
  valueRef.current = value
  const [attempt, setAttempt] = useState(1)
  const [hint, setHint] = useState('')
  const [accents, setAccents] = useState(false)
  const [voice, setVoice] = useState<Voice>('idle')
  const [live, setLive] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [micOff, setMicOff] = useState(() => isPaused('mic'))
  const box = useRef<HTMLTextAreaElement>(null)
  const dict = useRef<Dictation | null>(null)
  const firstVerdict = useRef<PhraseVerdict | null>(null)

  // La phrase : l'exemple du mot la première fois, puis une phrase nouvelle inventée par Sardi
  // (on ne retraduit pas toujours la même), sinon de nouveau l'exemple. Jamais une phrase avec un
  // mot pas encore appris : si l'exemple en a un, Sardi en invente une avec les mots appris.
  useEffect(() => {
    let alive = true
    const seen = seenPhrases(item.id)
    const base: PhraseSource = { fr: item.ex.fr, pt: item.ex.pt }
    const baseOk = fits(base.pt)
    setValue('')
    setAttempt(1)
    setHint('')
    setErr(null)
    firstVerdict.current = null
    if ((!seen.length && baseOk) || !getAiKey() || isOffline()) {
      if (baseOk) {
        setSrc(base)
        setPhase('write')
      } else onUnavailable()
      return
    }
    setPhase('loading')
    makePhrase(item, seen.filter((s) => s !== item.ex.fr), known(), fits).then((fresh) => {
      if (!alive) return
      const pick = fresh ?? (baseOk ? base : null)
      if (!pick) return onUnavailable()
      setSrc(pick)
      setPhase('write')
    })
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item])

  useEffect(() => {
    if (src) markPhraseSeen(item.id, src.fr)
  }, [src, item.id])

  // La case grandit avec le texte : toute la phrase reste visible.
  useEffect(() => {
    const el = box.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight + 4}px`
  }, [value, phase])

  // On quitte l'écran en pleine dictée : le micro se ferme.
  useEffect(
    () => () => {
      dict.current?.cancel()
      cancelListening()
    },
    [],
  )

  const key = getAiKey()
  const online = !isOffline()
  const gemMic = recorderSupported() && !!key && online
  const micOk = !micOff && (gemMic || sttSupported())
  const busy = phase !== 'write' || locked || voice !== 'idle'

  const finish = (r: Omit<Result, 'phrase'>, verdict?: PhraseVerdict, given = value.trim()) => {
    if (!src) return
    onResult({ ...r, given, phrase: { src, given, verdict, hint: hint || undefined } })
  }

  async function check() {
    const given = value.trim()
    if (!given || !src) return
    stopAudio()
    setErr(null)
    setPhase('judging')
    const v = await judgePhrase(src, item, given, attempt)
    if (!v) {
      // Sardi ne peut pas juger (pas de clé, pas de réseau) : identique au modèle = juste, sinon on compare soi-même.
      if (sameAsReference(given, src.pt)) return finish({ correct: true, ms: PHRASE_GOOD_MS })
      setPhase('self')
      return
    }
    if (v.target === 'ok') {
      // Le mot révisé est juste : c'est lui seul qui compte (les autres fautes sont corrigées, pas notées).
      if (attempt > 1) return finish({ correct: true, hints: 1 }, v)
      return finish({ correct: true, ms: v.brazil ? PHRASE_HARD_MS : PHRASE_GOOD_MS }, v)
    }
    if (attempt === 1) {
      // Un indice et un seul 2e essai : chercher soi-même marque plus que recevoir la réponse.
      firstVerdict.current = v
      setHint(v.target === 'absente' && !v.hint ? `Ta phrase évite le mot appris pour « ${item.fr} » : essaie avec lui.` : v.hint || 'Regarde encore le mot que tu révises.')
      setAttempt(2)
      setPhase('write')
      setTimeout(() => box.current?.focus(), 50)
      return
    }
    finish({ correct: false }, v)
  }

  // « Je ne sais pas » : pas la traduction d'office, mais ses mots mélangés à remettre dans l'ordre.
  // Moins efficace qu'un vrai rappel, mieux que lire la réponse. Réussi = trouvé avec aide (le mot
  // revient comme raté pour la mémoire, 2 pastéis) ; raté = « Il reviendra bientôt ».
  const giveUp = () => {
    stopAudio()
    cancelDictation()
    if (!tilesEx) return finish({ correct: false, gaveUp: true }, undefined, value.trim())
    setErr(null)
    setPhase('tiles')
  }
  const tilesEx = useMemo<Exercise | null>(() => {
    if (!src) return null
    const { answer, tiles } = orderTiles(src.pt)
    return tiles.length > 1 ? { ...ex, type: 'order', answer, tiles, accepted: [answer] } : null
  }, [src, ex])

  if (phase === 'tiles' && src && tilesEx) {
    return (
      <div className="phrase-ex phrase-tiles">
        <OrderExercise
          ex={tilesEx}
          locked={locked}
          head={
            <>
              <div className="ex-label">Traduire une phrase</div>
              <div className="ex-title">Remets les mots dans l’ordre</div>
              <div className="phrase-fr">{src.fr}</div>
            </>
          }
          onResult={(r) =>
            onResult({
              correct: r.correct,
              given: r.given,
              ...(r.correct ? { hints: 2 } : { gaveUp: true }),
              phrase: { src, given: r.given ?? '', tiles: true },
            })
          }
        />
      </div>
    )
  }

  // ---------- Dictée : on parle, le texte arrive dans la case, on le relit et on le corrige ----------
  async function beginDictation() {
    if (busy) return
    setErr(null)
    setLive('')
    if (!gemMic) {
      setVoice('rec')
      const out = await listenOnce({ manual: true, onText: setLive })
      setVoice('idle')
      setLive('')
      // Parmi les hypothèses de la dictée, celle qui colle le mieux à la phrase attendue.
      const said = out.kind === 'result' ? (biasTranscripts(out.transcripts, src ? [src.pt] : [])[0] ?? '') : ''
      if (said) addDictated(said)
      else if (out.kind === 'denied') setErr('Micro refusé. Écris ta phrase, ou autorise le micro dans les réglages.')
      else if (out.kind !== 'nothing') setErr('Je n’ai rien entendu. Réessaie, ou écris ta phrase.')
      return
    }
    try {
      dict.current = await startDictation({ key, onText: setLive, languages: ['pt-PT'] })
      setVoice('rec')
    } catch (e) {
      const name = (e as { name?: string })?.name
      setErr(
        name === 'NotAllowedError'
          ? isNativeApp()
            ? 'Micro refusé. Sur iPhone : Réglages > Fala > Micro. En attendant, écris ta phrase.'
            : 'Micro refusé. Sur iPhone : Réglages > Safari > Micro. En attendant, écris ta phrase.'
          : 'Impossible d’ouvrir le micro. Écris ta phrase.',
      )
    }
  }

  /** Ajoute le texte dicté à la case ; renvoie le contenu de la case obtenu. */
  function addDictated(text: string): string {
    const v = valueRef.current
    const next = v.trim() ? `${v.trim()} ${text}` : text
    valueRef.current = next
    setValue(next)
    return next
  }

  async function stopDictation() {
    if (!gemMic) {
      stopListening()
      return
    }
    const d = dict.current
    if (!d) return
    dict.current = null
    setVoice('stt')
    try {
      const { base64, type, seconds, live: heard } = await d.finish()
      // Le direct a écrit de l'espagnol : on fait retranscrire l'enregistrement en portugais.
      const expected = src ? [src.pt] : []
      const context = `Phrase à traduire : ${src?.fr ?? ''}`
      let text = heard && !looksSpanish(heard) ? biasTranscripts([heard], expected)[0] : ''
      if (!text && seconds >= 0.6) text = await transcribeAudio(key, base64, type, context, PHRASE_TRANSCRIBE_PROMPT, expected)
      if (!text) {
        setErr('Je n’ai rien entendu. Réessaie, ou écris ta phrase.')
        return
      }
      const shown = addDictated(text)
      // Le direct ne connaît pas la phrase attendue : s'il a écrit autre chose, on refait écouter
      // l'enregistrement en lui donnant la réponse attendue (pai / país, sábado / semana…).
      // Le texte de la case est remplacé seulement si l'élève n'y a pas encore touché.
      if (heard && text === biasTranscripts([heard], expected)[0] && !matchesExpected(text, expected) && seconds >= 0.6) {
        void transcribeAudio(key, base64, type, context, PHRASE_TRANSCRIBE_PROMPT, expected, heard)
          .then((better) => {
            if (better && !looksSpanish(better) && better !== text) setValue((v) => (v === shown ? shown.slice(0, shown.length - text.length) + better : v))
          })
          .catch(() => undefined)
      }
    } catch (e) {
      setErr(isNetworkError(e) ? 'Pas de réseau : écris ta phrase.' : 'La dictée n’a pas marché. Écris ta phrase.')
    } finally {
      setVoice('idle')
      setLive('')
      setTimeout(() => box.current?.focus(), 50)
    }
  }

  function cancelDictation() {
    dict.current?.cancel()
    dict.current = null
    cancelListening()
    setVoice('idle')
    setLive('')
  }

  if (phase === 'loading' || !src) {
    return (
      <>
        <div className="ex-label">Traduire une phrase</div>
        <div className="ex-title">{ex.prompt}</div>
        <div className="phrase-loading muted" role="status">
          <Drawn name="sparkle" className="ic" />
          Sardi prépare une phrase…
        </div>
      </>
    )
  }

  return (
    <div className="phrase-ex" data-ref={TEST ? src.pt : undefined}>
      <div className="ex-label">Traduire une phrase</div>
      <div className="ex-title">{ex.prompt}</div>
      <div className="phrase-fr">{src.fr}</div>
      <div className="phrase-target small">
        Avec le mot appris pour <b>« {item.fr} »</b>
      </div>

      {phase === 'self' ? (
        <SelfCheck
          given={value.trim()}
          src={src}
          onJudge={(ok) => finish({ correct: ok, selfAssessed: true, ...(ok ? { ms: PHRASE_GOOD_MS } : {}) })}
        />
      ) : (
        <>
          {hint && (
            <div className="phrase-hint" role="status">
              <Drawn name="idea" className="ic" />
              <span>
                <b>Presque.</b> {hint}
                <span className="small muted"> Dernier essai.</span>
              </span>
            </div>
          )}
          {voice !== 'idle' ? (
            <div className="phrase-rec" role="status" aria-live="polite">
              <div className="row spread" style={{ alignItems: 'center' }}>
                <span className="rec-line">
                  <span className="rec-dot" aria-hidden />
                  {voice === 'rec' ? 'Je t’écoute…' : 'Sardi écrit ce que tu as dit…'}
                </span>
                <span className="row" style={{ gap: 8 }}>
                  <button type="button" className="btn ghost small" onClick={cancelDictation} disabled={voice !== 'rec'} aria-label="Annuler la dictée">
                    <Drawn name="close" />
                  </button>
                  <button type="button" className="btn small" onClick={() => void stopDictation()} disabled={voice !== 'rec'}>
                    Terminé
                  </button>
                </span>
              </div>
              <div className={`tutor-live${live ? '' : ' empty'}`}>
                {value.trim() && <span className="muted">{value.trim()} </span>}
                {live ? live.split(/(\s+)/).map((w, i) => (/^\s+$/.test(w) ? w : <span key={i} className="live-word">{w}</span>)) : 'Parle en portugais : ton texte s’écrit ici.'}
              </div>
            </div>
          ) : (
            <>
              <div className="phrase-input">
                <textarea
                  ref={box}
                  rows={2}
                  className="text-input phrase-text"
                  value={value}
                  onChange={(e) => setValue(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault()
                      void check()
                    }
                  }}
                  placeholder={micOk ? 'Écris ou dicte ta phrase en portugais' : 'Écris ta phrase en portugais'}
                  aria-label="Ta traduction en portugais"
                  lang="pt-PT"
                  autoCapitalize="sentences"
                  autoCorrect="off"
                  spellCheck={false}
                  enterKeyHint="done"
                  disabled={busy}
                />
                {micOk && (
                  <button type="button" className="btn ghost phrase-mic" onClick={() => void beginDictation()} disabled={busy} aria-label="Dicter ma phrase">
                    <IconMic width={22} height={22} />
                  </button>
                )}
              </div>
              {value.trim() && micOk && <div className="small muted phrase-reread">Relis ta phrase et corrige-la si besoin avant de vérifier.</div>}
              <button
                type="button"
                className="accent-toggle"
                aria-expanded={accents}
                onClick={() => {
                  setAccents((o) => !o)
                  box.current?.focus()
                }}
                disabled={busy}
              >
                Caractères spéciaux <span aria-hidden="true">{accents ? '▴' : '▾'}</span>
              </button>
              {accents && (
                <div className="accent-keys">
                  {ACCENTS.map((a) => (
                    <button
                      type="button"
                      key={a}
                      onClick={() => {
                        setValue((v) => v + a)
                        box.current?.focus()
                      }}
                      disabled={busy}
                    >
                      {a}
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
          {err && <div className="notice small">{err}</div>}
          <div className="row type-help">
            <button type="button" className="btn ghost small" disabled={busy} onClick={giveUp}>
              Je ne sais pas
            </button>
            {micOk && voice === 'idle' && (
              <button
                type="button"
                className="btn ghost small"
                disabled={busy}
                onClick={() => {
                  pause('mic')
                  setMicOff(true)
                }}
              >
                Je ne peux pas parler
              </button>
            )}
          </div>
          <div style={{ marginTop: 'auto', paddingTop: 16 }}>
            <button className="btn block" disabled={!value.trim() || busy} onClick={() => void check()}>
              {phase === 'judging' ? 'Sardi relit…' : 'Vérifier'}
            </button>
          </div>
        </>
      )}
    </div>
  )
}

/** Sans Sardi (pas de clé, pas de réseau) : on compare soi-même avec une traduction possible. */
function SelfCheck({ given, src, onJudge }: { given: string; src: PhraseSource; onJudge: (ok: boolean) => void }) {
  return (
    <div className="phrase-self">
      <div className="small muted">Ta phrase</div>
      <div className="phrase-given" lang="pt-PT">
        {given}
      </div>
      <div className="small muted" style={{ marginTop: 10 }}>
        Une traduction possible
      </div>
      <div className="row" style={{ gap: 8, alignItems: 'center' }}>
        <AudioButton text={src.pt} />
        <PtText text={src.pt} style={{ fontWeight: 700 }} />
      </div>
      <div className="small muted" style={{ marginTop: 8 }}>
        D’autres phrases peuvent être justes.
      </div>
      <div className="row" style={{ gap: 8, marginTop: 14 }}>
        <button className="btn mint grow" onClick={() => onJudge(true)}>
          J’avais juste
        </button>
        <button className="btn ghost grow" onClick={() => onJudge(false)}>
          Pas juste
        </button>
      </div>
    </div>
  )
}

/** Correction dans la feuille de résultat : la phrase de l'élève, seuls les changements surlignés, une ligne de note. */
export function PhraseCorrection({ fb, ok }: { fb: PhraseFeedback; ok: boolean }) {
  const v = fb.verdict
  const fixed = v?.fixed && v.fixed.trim() !== fb.given.trim() ? v.fixed : ''
  const parts = fixed && fb.given ? wordDiff(fb.given, fixed) : null
  // Phrase remise dans l'ordre : juste, on ne la montre qu'une fois ; fausse, l'ordre donné puis le bon.
  const showGiven = !!fb.given && !(fb.tiles && ok)
  return (
    <div className="phrase-fb">
      {showGiven && (
        <div>
          <div className="small muted">{parts ? 'Ta phrase, corrigée' : 'Ta phrase'}</div>
          <div className="phrase-given" lang="pt-PT" data-testid="phrase-corrigee">
            {parts
              ? parts.map((p, i) => (
                  <Fragment key={i}>
                    <span className={p.op === 'same' ? undefined : `diff-${p.op}`}>{p.text}</span>
                    {i < parts.length - 1 ? ' ' : ''}
                  </Fragment>
                ))
              : fb.given}
          </div>
        </div>
      )}
      {v?.note && (
        <div className={`phrase-note${ok ? '' : ' ko'}`}>
          <Drawn name="idea" className="ic" />
          <span>{v.note}</span>
        </div>
      )}
      {v?.brazil && <div className="small phrase-br">Forme du Brésil : au Portugal, on le dit comme dans la correction.</div>}
      <div className="small muted" style={{ marginTop: 6 }}>
        {fb.tiles ? (ok ? 'La phrase' : 'Le bon ordre') : fb.given ? 'Une autre traduction' : 'Une traduction possible'}
      </div>
      <div className="row" style={{ gap: 8, alignItems: 'center' }}>
        <AudioButton text={fb.src.pt} />
        <div>
          <PtText text={fb.src.pt} style={{ fontWeight: 700, display: 'block' }} />
          <div className="small">{fb.src.fr}</div>
        </div>
      </div>
      {v?.variants.length ? (
        <div className="small phrase-variants">
          On peut aussi dire :{' '}
          {v.variants.map((x, i) => (
            <span key={i} lang="pt-PT">
              {i ? ' · ' : ''}
              <i>{x}</i>
            </span>
          ))}
        </div>
      ) : null}
    </div>
  )
}
