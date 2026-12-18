// « Réponds » : une question entendue en portugais (O que fizeste ontem à noite?), à laquelle on
// répond à voix haute. Le micro écoute la réponse et vérifie la forme du verbe.
// La question est posée tout de suite (pas d'exemple avant), en une minute au plus.
// « Je ne comprends pas la question » : traduction tout de suite, Sardi explique, puis aide si on bloque.
// « Je ne sais pas le conjuguer » : la réponse et la conjugaison tout de suite, puis on la dit (compte raté).
// Forme jamais réussie (nouvelle) : conjugaison et réponse montrées d'office, sans pénalité (au plus « Difficile »).
// Sans micro (« Je ne peux pas parler ») : on choisit la forme dans la réponse écrite.
// Sans son (« Je ne peux pas écouter ») : la question est écrite.
import { useEffect, useMemo, useRef, useState } from 'react'
import { verbData, shortTense } from '../core/verbs'
import { diagnose, type DrillItem } from '../core/verbDrill'
import { formChoices, heardOtherForm, questionFr, saidForm } from '../core/lessonVerbs'
import { resolveSlips, type VerbSlip } from '../core/verbSlips'
import type { CardResult } from './slips'
import { Rating, type Grade } from '../core/srs'
import { mulberry32 } from '../core/rng'
import { compareSpeech } from '../core/text'
import { cancelListening, listenOnce, sttSupported, stopListening } from '../platform/stt'
import { canSpeak, stop as stopAudio } from '../platform/tts'
import { askTutor, getAiKey, isOffline, judgeSpokenAnswer, refineDictation } from '../platform/ai'
import { biasTranscripts } from '../core/expectedSpeech'
import { isPaused, pause } from '../platform/pause'
import { AudioButton, useSpeak } from './Audio'
import { IconMic } from './icons'
import { MiniRow } from './Verbs'
import { Drawn } from './Drawn'
import { TutorButton } from './Tutor'
import { Rich } from './Rich'
import { Sardi } from './Sardi'
import { HoldFrButton, QaLine, useHold } from './HoldFr'
import { unitOfCard } from '../core/units'
import type { SlipKind } from '../core/verbSlips'

/** Nombre de fois où l'élève a dit « Je l'ai bien dit » (la dictée ou Sardi s'étaient trompés). */
export const BIEN_DIT_KEY = 'fala.bienDit'

const SLIP_LABEL: Record<SlipKind, string> = {
  temps: 'Bon verbe, mais pas le bon moment.',
  personne: 'Bon moment, mais pas la bonne personne.',
  forme: 'Cette forme n’existe pas : verbe irrégulier.',
}

/** Ma phrase, avec la forme fautive surlignée. */
function Marked({ text, wrong }: { text: string; wrong: string }) {
  const i = wrong ? text.toLowerCase().indexOf(wrong.toLowerCase()) : -1
  if (i < 0) return <>{text}</>
  return (
    <>
      {text.slice(0, i)}
      <mark className="vq-wrong">{text.slice(i, i + wrong.length)}</mark>
      {text.slice(i + wrong.length)}
    </>
  )
}

const TEST = typeof window !== 'undefined' && !!(window as unknown as { __FALA_TEST__?: boolean }).__FALA_TEST__

export interface VerbAnswer {
  grade: Grade
  ok: boolean
  ms: number
  given?: string
  /** micro (reconnaissance vocale), choix (sans micro) ou auto (jugé soi-même). */
  mode: 'micro' | 'choix' | 'auto'
  /** Note de la carte travaillée si elle diffère de la réponse (faute ailleurs que dans le verbe) ; null = ne pas la noter. */
  card?: CardResult | null
  /** Verbes mal conjugués dans la phrase dite (comptés dans la section Verbes). */
  slips?: VerbSlip[]
}

/** Réponse juste en moins de 10 s (question écoutée comprise) : « Bien » ; plus lent : « Presque ». */
const SLOW_MS = 10000
/** Durée maximale de l'exercice : passé ce délai, la réponse s'affiche (sauf si l'élève est en train de parler). */
const MAX_MS = 60000

type Mode = 'mic' | 'self' | 'choice'

const capitalize = (t: string) => (t ? t[0].toUpperCase() + t.slice(1) : t)
/** Pour comparer ma phrase et la correction sans tenir compte des majuscules ni de la ponctuation. */
const plain = (t: string) => t.toLowerCase().replace(/[.,!?;:«»"']/g, '').replace(/\s+/g, ' ').trim()

export function VerbQuestion({ item, isNew = false, onDone }: { item: DrillItem; isNew?: boolean; onDone: (a: VerbAnswer) => void }) {
  const data = verbData()
  const v = data.verbs[item.inf]
  const ph = item.phrase!
  const sardiContext = `Exercice « Réponds » sur le verbe ${item.inf} (${shortTense(item.tense)}). Question : ${ph.q}`
  const say = useSpeak()
  /** Bouton « FR » tenu : question (et réponse) en français, mêmes couleurs. */
  const [fr, holdProps] = useHold()
  const hasFr = !!(ph.qf && ph.af)
  const [mode, setMode] = useState<Mode>(() => (isPaused('mic') ? 'choice' : sttSupported() ? 'mic' : 'self'))
  const [noAudio, setNoAudio] = useState(() => isPaused('audio') || !canSpeak())
  const [showQ, setShowQ] = useState(noAudio)
  /** Aide demandée : 1 = question traduite, 2 = début de la réponse, 3 = conjugaison montrée. */
  /** Forme nouvelle ou jamais réussie : impossible à deviner, on la montre d'office. */
  const pre = isNew || !item.seen
  const [help, setHelp] = useState<0 | 1 | 2 | 3>(pre ? 3 : 0)
  /** La traduction de la question a été demandée (« Je ne comprends pas la question »). */
  const [asked, setAsked] = useState(false)
  /** Explication de Sardi (en direct), ou null si Sardi n'est pas joignable. */
  const [sardi, setSardi] = useState<string | null>(null)
  const [elapsed, setElapsed] = useState(0)
  const helpRef = useRef(0)
  const moreHelp = (h: 1 | 2 | 3) => {
    helpRef.current = h
    setHelp(h)
  }
  const [listening, setListening] = useState(false)
  /** Ce que la dictée entend pendant qu'on parle. */
  const [live, setLive] = useState('')
  /** Sardi est en train de juger une réponse différente du modèle. */
  const [judging, setJudging] = useState(false)
  /** Réponse libre de l'élève, jugée valable (ou à corriger) par Sardi. */
  const [own, setOwn] = useState<{ said: string; fixed: string; note: string; same?: boolean } | null>(null)
  const [hint, setHint] = useState<string | null>(null)
  /** Ce que la dictée a compris, modifiable au clavier avant « Envoyer ». */
  const [draft, setDraft] = useState<{ text: string; heard: string; alts: string[]; ms: number } | null>(null)
  const [fallback, setFallback] = useState<string | null>(null)
  const [revealed, setRevealed] = useState(false)
  const [result, setResult] = useState<VerbAnswer | null>(null)
  const [picked, setPicked] = useState<string | null>(null)
  /** Forme déjà sue mais ratée : ma phrase, la forme fautive, le type d'erreur, puis un 2e essai. */
  const [retry, setRetry] = useState<{ said: string; wrong: string; label: string } | null>(null)
  const retried = useRef(false)
  const t0 = useRef(Date.now())
  /** Écoute abandonnée (« Recommencer », « Je ne peux pas parler ») : on ignore son résultat. */
  const dropped = useRef(false)
  const rule = useMemo(() => {
    const u = unitOfCard(item.cardId, data)
    return u && !u.reg ? u : null
  }, [item.cardId, data])
  const choices = useMemo(() => formChoices(item, v, mulberry32(item.cardId.length * 977 + item.person)), [item, v])
  const [before, after] = useMemo(() => {
    const i = ph.a!.indexOf(ph.ans)
    return i < 0 ? [ph.a!, ''] : [ph.a!.slice(0, i), ph.a!.slice(i + ph.ans.length)]
  }, [ph])

  const playQ = () => {
    if (!noAudio) void say(ph.q!).catch(() => undefined)
  }
  useEffect(() => {
    playQ()
    t0.current = Date.now()
    return () => cancelListening()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const finish = (a: VerbAnswer) => {
    setResult(a)
    setRevealed(true)
    if (!noAudio) void say(ph.a!).catch(() => undefined)
  }
  /** Aide reçue : la réponse ne peut plus valoir « Bien » (conjugaison vue : à revoir bientôt). */
  const capGrade = (g: Grade): Grade => {
    const h = helpRef.current
    if (pre) return g === Rating.Good ? Rating.Hard : g
    if (h >= 3) return Rating.Again
    // Aide ou 2e essai : juste, mais pas « Bien ».
    return (h >= 2 || retried.current) && g === Rating.Good ? Rating.Hard : g
  }

  // Une minute au plus : la réponse s'affiche, sans jamais couper le micro ni Sardi qui juge.
  useEffect(() => {
    if (revealed) return
    const id = window.setInterval(() => setElapsed(Date.now() - t0.current), 500)
    return () => window.clearInterval(id)
  }, [revealed])
  useEffect(() => {
    if (revealed || listening || judging || draft || elapsed < MAX_MS) return
    setHint('Une minute est passée : voici une réponse possible.')
    if (mode === 'self') setRevealed(true)
    else finish({ grade: Rating.Again, ok: false, ms: elapsed, mode: mode === 'choice' ? 'choix' : 'micro' })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [elapsed, listening, judging, revealed, draft])

  const notUnderstood = () => {
    setShowQ(true)
    setAsked(true)
    if (helpRef.current < 1) moreHelp(1)
    const key = getAiKey()
    if (!key || isOffline()) return
    setSardi('')
    const ask = `Je ne comprends pas cette question : « ${ph.q} ». Traduis-la en français, puis dis en une phrase ce qu’elle me demande. Ne donne pas la réponse. Deux lignes au plus.`
    askTutor(key, sardiContext, [{ role: 'user', text: ask }], (t) => setSardi(t)).then(setSardi, () => setSardi(null))
  }

  const listen = async () => {
    stopAudio()
    setListening(true)
    setLive('')
    setFallback(null)
    setHint(null)
    dropped.current = false
    const ms = Date.now() - t0.current
    // On laisse parler (pauses comprises) : c'est l'élève qui touche « Envoyer ».
    const out = await listenOnce({ manual: true, onText: setLive })
    setListening(false)
    if (dropped.current) return
    if (out.kind === 'result') {
      // On relit ce que la dictée a compris (corrigeable au clavier), puis « Envoyer ».
      // La dictée penche vers la réponse modèle (mots qui sonnent pareil), puis Sardi relit.
      const expected = [ph.a!]
      const alts = biasTranscripts(out.transcripts, expected)
      const heard = alts[0] ?? ''
      setDraft({ text: capitalize(heard), heard, alts, ms })
      void refineDictation(heard, expected, ph.q).then((fixed) => {
        if (fixed) setDraft((d) => (d && d.heard === heard && d.text === capitalize(heard) ? { ...d, text: capitalize(fixed), heard: fixed, alts: [fixed, ...alts] } : d))
      })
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

  /** Envoi de ma réponse (dictée, corrigée ou non) : juste ou faux tout de suite, sans « Réessaie ». */
  const send = async () => {
    if (!draft) return
    const said = draft.text.trim()
    if (!said) return
    const edited = plain(said) !== plain(draft.heard)
    const transcripts = edited ? [said] : draft.alts
    const ms = draft.ms
    setDraft(null)
    const fast = ms <= SLOW_MS
    const usedForm = saidForm(transcripts, ph.ans)
    // C'est toujours MA phrase qui s'affiche et qui est jugée, jamais la réponse modèle à sa place.
    if (usedForm && compareSpeech(transcripts, [ph.a!]).score >= 0.9) {
      setOwn({ said, fixed: '', note: '', same: true })
      finish({ grade: capGrade(fast ? Rating.Good : Rating.Hard), ok: true, ms, given: said, mode: 'micro' })
      return
    }
    // Phrase à moi (ex. « Não, não precisei de ajuda ») : Sardi juge si elle est valable.
    setJudging(true)
    const verdict = await judgeSpokenAnswer({ question: ph.q!, model: ph.a!, said, context: `Exercice sur le verbe ${item.inf} (${shortTense(item.tense)}).` })
    setJudging(false)
    if (verdict?.ok) {
      setOwn({ said, fixed: verdict.fixed, note: verdict.note })
      // Juste ; « Bien » seulement si la forme travaillée a été utilisée.
      finish({ grade: capGrade(usedForm && fast ? Rating.Good : Rating.Hard), ok: true, ms, given: said, mode: 'micro' })
      return
    }
    if (!verdict && usedForm) {
      // Sans Sardi : la forme du verbe est la bonne, mais le reste de la phrase n'a pas pu être vérifié.
      setOwn({ said, fixed: '', note: 'La forme du verbe est la bonne.' })
      finish({ grade: capGrade(Rating.Hard), ok: true, ms, given: said, mode: 'micro' })
      return
    }
    if (verdict) {
      setOwn({ said, fixed: verdict.fixed, note: verdict.note })
      setHint(verdict.note || null)
      // Où est la faute ? Un verbe mal conjugué compte contre ce verbe et ce temps ; une faute
      // de vocabulaire ou d'article ne pénalise pas la forme travaillée.
      const slips = resolveSlips(verdict.verbs, data)
      const other = usedForm ? null : heardOtherForm(transcripts, v, ph.ans)
      const otherForm = !!other
      const mine = slips.find((s) => s.inf === item.inf)
      const onTarget = otherForm || !!mine
      // Forme déjà réussie avant : on montre où est la faute et son type, et on laisse un 2e essai.
      if (onTarget && item.seen && !retried.current) {
        retried.current = true
        const d = other ? diagnose(other, item, v, data) : null
        const label = mine ? SLIP_LABEL[mine.kind] : d && !d.ok ? d.hint : 'Regarde bien le verbe.'
        setOwn(null)
        setHint(null)
        setRetry({ said, wrong: mine?.said ?? other ?? '', label })
        return
      }
      const card: CardResult | null = onTarget
        ? { grade: Rating.Again, ok: false }
        : usedForm
          ? { grade: capGrade(Rating.Hard), ok: true }
          : verdict.fault === 'autre'
            ? null
            : { grade: Rating.Again, ok: false }
      finish({ grade: Rating.Again, ok: false, ms, given: said, mode: 'micro', card, slips })
      return
    }
    // Sardi ne peut pas juger (pas de réseau ou pas de clé) : l'élève juge lui-même sa réponse.
    setOwn({ said, fixed: '', note: '' })
    setMode('self')
    setRevealed(true)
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
    finish({ grade: ok ? capGrade(ms <= SLOW_MS ? Rating.Good : Rating.Hard) : Rating.Again, ok, ms, given: c, mode: 'choix' })
  }

  const noListen = () => {
    pause('audio')
    stopAudio()
    setNoAudio(true)
    setShowQ(true)
  }
  const noSpeak = () => {
    pause('mic')
    dropped.current = true
    cancelListening()
    setListening(false)
    setDraft(null)
    setHint(null)
    setMode('choice')
  }

  /** La dictée (ou Sardi) s'est trompée : la réponse compte juste, et aucun verbe n'est compté faux. */
  const bienDit = () => {
    localStorage.setItem(BIEN_DIT_KEY, String((Number(localStorage.getItem(BIEN_DIT_KEY)) || 0) + 1))
    const given = retry?.said ?? result?.given
    onDone({ grade: Rating.Hard, ok: true, ms: result?.ms ?? Date.now() - t0.current, given, mode: 'micro', card: { grade: Rating.Hard, ok: true }, slips: [] })
  }

  const question = (
    <div className="vq-question">
      {(!noAudio || hasFr) && (
        <div className="row" style={{ justifyContent: 'center', gap: 12, alignItems: 'center' }}>
          {!noAudio && <AudioButton text={ph.q!} big />}
          {!noAudio && <AudioButton text={ph.q!} slow />}
          {hasFr && <HoldFrButton held={fr} props={holdProps} />}
        </div>
      )}
      {fr && hasFr ? (
        <div className="vq-text vq-fr">
          <QaLine text={ph.qf!} lang="fr" />
        </div>
      ) : showQ ? (
        <div className="vq-text" lang="pt-PT">
          {ph.qc ? <QaLine text={ph.qc} lang="pt-PT" /> : ph.q}
          <div className="small muted" lang="fr">
            {ph.gloss}
          </div>
        </div>
      ) : (
        <button className="btn ghost small" onClick={() => setShowQ(true)}>
          Voir la question
        </button>
      )}
      {!revealed && !asked && (help === 0 || pre) && (
        <div className="vq-help-btns">
          <button className="btn ghost small" onClick={notUnderstood}>
            Je ne comprends pas la question
          </button>
          {mode !== 'choice' && help === 0 && (
            <button className="btn ghost small" onClick={() => (setShowQ(true), moreHelp(3))}>
              Je ne sais pas le conjuguer
            </button>
          )}
        </div>
      )}
      {!revealed && help > 0 && (
        <div className="vq-help" role="status">
          {asked && <div className="vq-help-fr">{ph.qf ? <QaLine text={ph.qf} lang="fr" /> : questionFr(ph.cue, ph.gloss)}</div>}
          {asked && sardi !== null && (
            <div className="vq-help-sardi">
              <Sardi size={34} mood={sardi ? 'idle' : 'think'} says={sardi} />
              <div className="small">{sardi ? <Rich text={sardi} /> : 'Sardi traduit…'}</div>
            </div>
          )}
          {help === 2 && (
            <div className="vq-help-start">
              <div lang="pt-PT" className="vq-help-gap">
                {before}
                <span className="gap"> </span>
                {after}
              </div>
              <div className="small muted">
                {item.inf} · {shortTense(item.tense)}
              </div>
            </div>
          )}
          {help >= 3 && (
            <div className="vq-conj">
              {pre && <div className="vq-conj-new">Forme nouvelle : la voici</div>}
              <div className="small muted">
                {item.inf} · {shortTense(item.tense)}
              </div>
              <MiniRow v={v} tense={item.tense} person={item.person} />
              {rule && (
                <div className="small muted why-rule">
                  <b>{rule.name}</b> : {rule.rule}
                </div>
              )}
              <div className="vq-conj-answer row" lang="pt-PT">
                {ph.ac ? (
                  <QaLine text={ph.ac} lang="pt-PT" />
                ) : (
                  <span>
                    {before}
                    <b className="vq-form">{ph.ans}</b>
                    {after}
                  </span>
                )}
                {!noAudio && <AudioButton text={ph.a!} />}
              </div>
              {mode === 'mic' && <div className="small">À toi : dis la phrase au micro.</div>}
            </div>
          )}
          {help < 3 && (
            <button className="btn ghost small" onClick={() => moreHelp(help === 1 ? 2 : 3)}>
              {help === 1 ? 'Aide-moi à répondre' : 'Voir la conjugaison'}
            </button>
          )}
        </div>
      )}
    </div>
  )

  return (
    <div className="vq" data-model={TEST ? ph.a : undefined}>
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <div className="ex-label">{isNew ? 'Nouvelle forme' : 'Réponds'}</div>
        {!revealed && <TutorButton context={`${sardiContext} En plein exercice : ne donne pas la réponse, seulement un indice si l’élève le demande.`} />}
      </div>
      <div className="ex-title">{mode === 'choice' ? 'Complète la réponse' : 'Réponds à voix haute'}</div>
      {!revealed && (
        <div className="vq-timer" aria-hidden="true">
          <i style={{ width: `${Math.max(0, 100 - (elapsed / MAX_MS) * 100)}%` }} />
        </div>
      )}
      {question}

      {!revealed && mode === 'mic' && (
        <>
          {retry && !listening && !draft && !judging && (
            <div className="notice info vq-retry" role="status">
              <div lang="pt-PT" className="vq-retry-said">
                <Marked text={capitalize(retry.said)} wrong={retry.wrong} />
              </div>
              <div className="small">
                {retry.label} <b>Réessaie.</b>
              </div>
              <button className="btn ghost small" onClick={bienDit}>
                Je l’ai bien dit
              </button>
            </div>
          )}
          {!listening && !judging && !draft && (
            <button className="mic" onClick={listen} aria-label="Répondre au micro">
              <IconMic />
            </button>
          )}
          {draft && !judging && (
            <>
              <textarea
                className="live-said vq-draft"
                lang="pt-PT"
                aria-label="Ta réponse (modifiable)"
                rows={2}
                autoCapitalize="sentences"
                autoCorrect="off"
                spellCheck={false}
                value={draft.text}
                onChange={(e) => setDraft({ ...draft, text: e.target.value })}
              />
              <div className="row live-actions">
                <button className="btn ghost" onClick={() => (setDraft(null), void listen())} aria-label="Redire au micro">
                  <IconMic width={20} height={20} />
                </button>
                <button className="btn" disabled={!draft.text.trim()} onClick={() => void send()}>
                  Envoyer
                </button>
              </div>
            </>
          )}
          {listening && (
            <>
              <div className="live-said on" lang="pt-PT" aria-live="polite">
                <span className="live-mic"><IconMic width={24} height={24} /></span>
                <span>{live || '…'}</span>
              </div>
              <div className="row live-actions">
                <button className="btn ghost" onClick={() => ((dropped.current = true), cancelListening(), setLive(''))}>
                  Recommencer
                </button>
                <button className="btn" onClick={stopListening}>
                  Terminé
                </button>
              </div>
            </>
          )}
          <p className="muted small" style={{ textAlign: 'center' }}>
            {judging
              ? 'Sardi vérifie ta réponse…'
              : listening
                ? 'Prends ton temps, puis touche « Terminé »'
                : draft
                  ? 'Corrige si besoin, puis envoie'
                  : 'Réponds par une phrase, comme tu veux'}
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
          {TEST && !retry && (
            <button
              className="btn ghost small"
              onClick={() => {
                if (item.seen && !retried.current) {
                  retried.current = true
                  setRetry({ said: `Eu ${item.inf}.`, wrong: item.inf, label: SLIP_LABEL.forme })
                } else finish({ grade: Rating.Again, ok: false, ms: 1000, given: `Eu ${item.inf}.`, mode: 'micro', slips: [] })
              }}
            >
              (test) verbe faux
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
            <div className="row" style={{ gap: 8, alignItems: 'center', marginBottom: 8 }}>
              <div className={`notice ${result.ok ? 'ok' : 'err'}`} style={{ flex: 1 }}>
                {result.ok ? (own && own.note ? 'Réponse valable !' : 'Exact !') : hint ?? 'Voici la bonne réponse.'}
              </div>
              <TutorButton
                context={`${sardiContext}\nRéponse modèle : ${ph.a}\nRéponse de l’élève : ${own ? own.fixed || own.said : result.given ?? '(forme choisie)'} (${result.ok ? 'jugée juste' : 'jugée fausse'})`}
                label="Pourquoi ?"
              />
            </div>
          )}
          {own && (
            <div className="own-answer" style={{ marginBottom: 8 }}>
              <div className="small muted">Ta réponse</div>
              <div lang="pt-PT" className="own-said">{capitalize(own.said)}</div>
              {own.fixed && plain(own.fixed) !== plain(own.said) && (
                <div className="small">
                  Correction : <b lang="pt-PT">{own.fixed}</b>
                </div>
              )}
              {own.note && <div className="small">{own.note}</div>}
              {!result && <div className="small">Si ta réponse répond bien à la question, compte-la juste.</div>}
              <div className="small muted" style={{ marginTop: 6 }}>{(result?.ok || !result) && !own.same ? 'Autre réponse possible' : 'Réponse modèle'}</div>
            </div>
          )}
          <div className="drill-answer phrase row" style={{ justifyContent: 'center', gap: 10 }}>
            {fr && hasFr ? (
              <QaLine text={ph.af!} lang="fr" />
            ) : ph.ac ? (
              <QaLine text={ph.ac} lang="pt-PT" />
            ) : (
              <span lang="pt-PT">
                {before}
                <b className="vq-form">{ph.ans}</b>
                {after}
              </span>
            )}
            <AudioButton text={ph.a!} />
          </div>
          <div className="small muted" style={{ textAlign: 'center', marginTop: 6 }}>
            {item.inf} · {shortTense(item.tense)}
          </div>
          <MiniRow v={v} tense={item.tense} person={item.person} />
          {result && !result.ok && rule && (
            <div className="small muted why-rule" style={{ textAlign: 'center', marginTop: 6 }}>
              <b>{rule.name}</b> : {rule.rule}
            </div>
          )}
          {result?.slips
            ?.filter((s) => !(s.inf === item.inf && s.tense === item.tense && s.person === item.person) && data.verbs[s.inf])
            .slice(0, 2)
            .map((s) => (
              <div key={`${s.inf}${s.tense}${s.person}`} className="vq-slip">
                <div className="small muted" style={{ textAlign: 'center', marginTop: 8 }}>
                  {s.inf} · {shortTense(s.tense)}
                </div>
                <MiniRow v={data.verbs[s.inf]} tense={s.tense} person={s.person} />
              </div>
            ))}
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
      {result && !result.ok && result.mode === 'micro' && result.given && (
        <button className="btn ghost block" style={{ marginTop: 8 }} onClick={bienDit}>
          Je l’ai bien dit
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
