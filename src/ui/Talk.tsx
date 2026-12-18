import { PtText } from './PtText'
import { TutorButton } from './Tutor'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { Dialogue } from '../core/types'
import { compareSpeech } from '../core/text'
import { mulberry32, shuffle } from '../core/rng'
import { getDialogueResults, recordDialogue } from '../data/repo'
import { isNativeApp } from '../platform/native'
import { cancelListening, listenOnce, sttSupported, stopListening } from '../platform/stt'
import { judgeSpokenAnswer, refineDictation } from '../platform/ai'
import { biasTranscripts } from '../core/expectedSpeech'
import { haptic, sfx } from '../platform/feedback'
import { stop as stopAudio } from '../platform/tts'
import { useApp } from './context'
import { AudioButton, useSpeak } from './Audio'
import { IconBack, IconMic } from './icons'
import { HapticTap } from './Haptic'
import { Drawn } from './Drawn'
import { MiniRow } from './Verbs'
import { recordSlips } from './slips'
import { resolveSlips, type VerbSlip } from '../core/verbSlips'
import { shortTense, verbData } from '../core/verbs'

export function TalkList({ onOpen }: { onOpen: (d: Dialogue) => void }) {
  const { catalog } = useApp()
  const [results, setResults] = useState<Map<string, { best: number }>>(new Map())
  useEffect(() => {
    getDialogueResults().then(setResults)
  }, [])
  return (
    <div className="page" data-tuto="parler">
      <h1>Conversations</h1>
      <p className="muted">
        Écoute la réplique, puis choisis ou dis ta réponse.
      </p>
      <div className="stack">
        {catalog.dialogues.map((d) => {
          const r = results.get(d.id)
          return (
            <button key={d.id} className="card" style={{ width: '100%', textAlign: 'left' }} onClick={() => onOpen(d)}>
              <div className="row spread">
                <b>{d.title}</b>
                <span className="badge soft">{d.level}</span>
              </div>
              <div className="small muted" style={{ marginTop: 4 }}>
                {d.situation}
              </div>
              {r && <div className="small" style={{ marginTop: 6, color: 'var(--mint)', fontWeight: 700 }}>Meilleur score : {r.best} %</div>}
            </button>
          )
        })}
      </div>
    </div>
  )
}

interface Line {
  who: 'npc' | 'me'
  pt: string
  fr: string
}

export function DialoguePlayer({ dialogue, onBack }: { dialogue: Dialogue; onBack: () => void }) {
  const { settings, catalog } = useApp()
  const say = useSpeak()
  /** Verbes mal conjugués dans ma dernière réponse : leur conjugaison s'affiche sous la correction. */
  const [slips, setSlips] = useState<VerbSlip[]>([])
  const [turn, setTurn] = useState(0)
  const [mine, setMine] = useState<Line[]>([])
  const [showFr, setShowFr] = useState(false)
  const [revealed, setRevealed] = useState<Set<number>>(new Set())
  const [optFr, setOptFr] = useState(false)
  const [picked, setPicked] = useState<number | null>(null)
  const [score, setScore] = useState(0)
  const [listening, setListening] = useState(false)
  const [speechMsg, setSpeechMsg] = useState<string | null>(null)
  const [live, setLive] = useState('')
  const [judging, setJudging] = useState(false)
  /** Ce que la dictée a compris, corrigeable au clavier avant « Envoyer ». */
  const [draft, setDraft] = useState<{ text: string; heard: string; alts: string[] } | null>(null)
  /** Ma réponse libre, jugée valable par Sardi : elle remplace la réponse proposée dans le fil. */
  const [ownLine, setOwnLine] = useState<string | null>(null)
  const dropped = useRef(false)
  const end = useRef<HTMLDivElement>(null)
  const t = dialogue.turns[turn]
  const options = useMemo(() => (t ? shuffle(t.options, mulberry32(turn * 31 + dialogue.order)) : []), [t, turn, dialogue.order])
  const finished = turn >= dialogue.turns.length
  // Fil de la conversation : répliques de l'interlocuteur et mes réponses.
  const lines: Line[] = []
  dialogue.turns.slice(0, turn + 1).forEach((tt, i) => {
    lines.push({ who: 'npc', pt: tt.npc.pt, fr: tt.npc.fr })
    if (mine[i]) lines.push(mine[i])
  })

  useEffect(() => {
    if (!t) return
    const timer = setTimeout(() => void say(t.npc.pt).catch(() => undefined), 300)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turn])

  // On quitte la conversation pendant l'écoute : on arrête le micro sans rien compter.
  useEffect(
    () => () => {
      dropped.current = true
      cancelListening()
    },
    [],
  )

  useEffect(() => {
    end.current?.scrollIntoView({ behavior: 'smooth' })
  }, [lines, picked])

  useEffect(() => {
    if (finished) {
      const pct = Math.round((score / dialogue.turns.length) * 100)
      recordDialogue(dialogue.id, pct)
      if (settings.sound) sfx.complete()
      if (settings.haptics) haptic('complete')
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finished])

  const choose = (i: number) => {
    if (picked !== null) return
    setPicked(i)
    const o = options[i]
    if (o.ok) {
      setScore((s) => s + 1)
      if (settings.sound) sfx.correct()
      if (settings.haptics) haptic('correct')
    } else {
      if (settings.sound) sfx.wrong()
      if (settings.haptics) haptic('wrong')
    }
  }

  const speakAnswer = async () => {
    stopAudio()
    dropped.current = false
    setLive('')
    setSpeechMsg(null)
    setListening(true)
    // On laisse parler, pauses comprises : c'est moi qui touche « Terminé ».
    const out = await listenOnce({ manual: true, onText: setLive })
    setListening(false)
    if (dropped.current) return
    if (out.kind !== 'result') {
      setSpeechMsg(
        out.kind === 'denied'
          ? isNativeApp()
            ? 'Micro ou reconnaissance vocale refusés : Réglages > Fala, active Micro et Reconnaissance vocale.'
            : 'Micro ou dictée refusés : active la dictée (Réglages > Général > Clavier > Dictée) et autorise le micro pour Safari.'
          : out.kind === 'offline'
          ? 'Sans réseau, la reconnaissance vocale ne répond pas. Dis ta réponse à voix haute puis touche-la ci-dessous.'
          : out.kind === 'timeout' || out.kind === 'unsupported'
          ? 'La reconnaissance vocale n’a rien renvoyé. Dis ta réponse à voix haute puis touche-la ci-dessous.'
          : 'Je n’ai rien entendu. Réessaie ou touche ta réponse.',
      )
      return
    }
    // La dictée penche vers les réponses proposées (mots qui sonnent pareil), puis Sardi relit.
    const expected = t ? t.options.map((o) => o.pt) : []
    const alts = biasTranscripts(out.transcripts, expected)
    const heard0 = alts[0] ?? ''
    const cap = (x: string) => (x ? x[0].toUpperCase() + x.slice(1) : '')
    setDraft({ text: cap(heard0), heard: heard0, alts })
    if (t)
      void refineDictation(heard0, expected, t.npc.pt).then((fixed) => {
        if (fixed) setDraft((d) => (d && d.heard === heard0 && d.text === cap(heard0) ? { text: cap(fixed), heard: fixed, alts: [fixed, ...alts] } : d))
      })
  }

  /** Envoi de ma réponse (dictée, corrigée ou non) : juste ou faux tout de suite. */
  const sendDraft = async () => {
    if (!draft) return
    const heard = draft.text.trim()
    if (!heard) return
    const norm = (x: string) => x.toLowerCase().replace(/[.,!?;:«»"']/g, '').replace(/\s+/g, ' ').trim()
    const transcripts = norm(heard) === norm(draft.heard) ? draft.alts : [heard]
    setDraft(null)
    // Une des réponses proposées ?
    let best = -1
    let bestScore = 0
    options.forEach((o, i) => {
      const r = compareSpeech(transcripts, [o.pt])
      if (r.score > bestScore) {
        bestScore = r.score
        best = i
      }
    })
    if (best >= 0 && bestScore >= 0.6) {
      setSpeechMsg(`J’ai compris : « ${heard} »`)
      choose(best)
      return
    }
    // Réponse à moi : si elle répond bien à la réplique et se dit ainsi, elle compte juste.
    const good = t.options.find((x) => x.ok)!
    setJudging(true)
    const verdict = await judgeSpokenAnswer({
      question: t.npc.pt,
      model: good.pt,
      said: heard,
      context: `Conversation « ${dialogue.title} » (${dialogue.situation}). Répliques précédentes : ${lines.map((l) => l.pt).join(' / ')}`,
    })
    setJudging(false)
    if (verdict?.ok) {
      const mineText = verdict.fixed || heard
      setOwnLine(mineText)
      setSpeechMsg(`Réponse valable : « ${mineText} ».${verdict.note ? ` ${verdict.note}` : ''}`)
      choose(options.indexOf(good))
      return
    }
    if (verdict) {
      // Faux tout de suite (pas de « Réessaie ») : la bonne réponse s'affiche.
      setSpeechMsg(`« ${heard} » : ${verdict.note}${verdict.fixed ? ` On dirait : « ${verdict.fixed} ».` : ''}`)
      // Un verbe mal conjugué compte comme une erreur sur ce verbe et ce temps (section Verbes).
      const found = resolveSlips(verdict.verbs, verbData())
      setSlips(found)
      void recordSlips(found, catalog.items).catch(() => undefined)
      setPicked(-1)
      if (settings.sound) sfx.wrong()
      if (settings.haptics) haptic('wrong')
      return
    }
    setSpeechMsg(`« ${heard} » : touche la réponse la plus proche.`)
  }

  const continueTurn = () => {
    const o = options[picked!] as (typeof options)[number] | undefined
    const good = t.options.find((x) => x.ok)!
    setMine((l) => [...l, ownLine ? { who: 'me', pt: ownLine, fr: '(ta réponse)' } : { who: 'me', pt: o?.ok ? o.pt : good.pt, fr: o?.ok ? o.fr : good.fr }])
    setOwnLine(null)
    setDraft(null)
    stopAudio()
    setPicked(null)
    setOptFr(false)
    setSpeechMsg(null)
    setSlips([])
    setTurn((n) => n + 1)
  }

  return (
    <div className="session">
      <div className="session-top">
        <button className="icon-btn" onClick={() => (stopAudio(), onBack())} aria-label="Retour">
          <IconBack />
        </button>
        <div style={{ flex: 1 }}>
          <b>{dialogue.title}</b>
          <div className="small muted">{dialogue.situation}</div>
        </div>
        <TutorButton
          context={`Conversation « ${dialogue.title} » (${dialogue.situation}).\nRépliques jusqu’ici :\n${lines.map((l) => `${l.who === 'npc' ? 'Interlocuteur' : 'Élève'} : ${l.pt} (${l.fr})`).join('\n')}${!finished && t ? `\nRéponses proposées : ${t.options.map((o) => o.pt).join(' / ')} (ne dis pas laquelle est la bonne sauf si on te le demande)` : ''}`}
        />
        <button className="chip" aria-pressed={showFr} onClick={() => setShowFr(!showFr)}>
          FR
        </button>
      </div>
      <div className="stage" style={{ paddingBottom: 16 }}>
        {lines.map((l, i) => (
          <div key={i} className={`bubble ${l.who}`}>
            <div className="row" style={{ gap: 8, alignItems: 'flex-start' }}>
              <PtText text={l.pt} style={{ flex: 1 }} />
              <AudioButton text={l.pt} />
              <AudioButton text={l.pt} slow />
            </div>
            {showFr || revealed.has(i) ? (
              <div className="tr">{l.fr}</div>
            ) : (
              <button
                type="button"
                className="tr-btn"
                onClick={() => setRevealed((r) => new Set(r).add(i))}
              >
                Traduire
              </button>
            )}
          </div>
        ))}

        {!finished && t && (
          <div className="stack" style={{ marginTop: 12 }}>
            <div className="row spread">
              <div className="ex-label">Ta réponse</div>
              {picked === null && !showFr && (
                <button type="button" className="tr-btn" onClick={() => setOptFr(!optFr)}>
                  {optFr ? 'Masquer la traduction' : 'Traduire les réponses'}
                </button>
              )}
            </div>
            {options.map((o, i) => {
              let cls = 'choice'
              if (picked !== null) {
                if (o.ok) cls += ' right'
                else if (i === picked) cls += ' wrong shake'
              }
              return (
                <HapticTap key={i} onTap={() => choose(i)} disabled={picked !== null}>
                <button className={cls} onClick={() => choose(i)} disabled={picked !== null} style={{ width: '100%' }}>
                  <span lang="pt-PT">{o.pt}</span>
                  {(optFr || showFr || picked !== null) && <div className="small muted" style={{ fontWeight: 500 }}>{o.fr}</div>}
                  {picked !== null && o.why && (i === picked || o.ok) && <div className="small" style={{ fontWeight: 500, marginTop: 4 }}>{o.why}</div>}
                </button>
                </HapticTap>
              )
            })}
            {picked === null && settings.speechExercises && sttSupported() && !listening && !judging && !draft && (
              <button className="btn coral block" onClick={speakAnswer}>
                <IconMic width={22} height={22} /> Dire ma réponse
              </button>
            )}
            {listening && (
              <>
                <div className="live-said on" lang="pt-PT" aria-live="polite">
                  <span className="live-mic"><IconMic width={24} height={24} /></span>
                  <span>{live || 'Je t’écoute… prends ton temps'}</span>
                </div>
                <div className="row live-actions">
                  <button className="btn ghost" onClick={() => ((dropped.current = true), cancelListening(), setLive(''))}>
                    Recommencer
                  </button>
                  <button className="btn coral" onClick={stopListening}>
                    Terminé
                  </button>
                </div>
              </>
            )}
            {draft && !judging && picked === null && (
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
                  <button className="btn ghost" onClick={() => (setDraft(null), void speakAnswer())} aria-label="Redire au micro">
                    <IconMic width={20} height={20} />
                  </button>
                  <button className="btn coral" disabled={!draft.text.trim()} onClick={() => void sendDraft()}>
                    Envoyer
                  </button>
                </div>
              </>
            )}
            {judging && <div className="notice small">Sardi vérifie ta réponse…</div>}
            {speechMsg && <div className="notice small">{speechMsg}</div>}
            {slips.slice(0, 2).map((s) => (
              <div key={`${s.inf}${s.tense}${s.person}`} className="vq-slip">
                <div className="small muted" style={{ textAlign: 'center' }}>
                  {s.inf} · {shortTense(s.tense)}
                </div>
                <MiniRow v={verbData().verbs[s.inf]} tense={s.tense} person={s.person} />
              </div>
            ))}
            {picked !== null && (
              <button className="btn block" onClick={continueTurn}>
                Continuer
              </button>
            )}
          </div>
        )}

        {finished && (
          <div className="card" style={{ marginTop: 16, textAlign: 'center' }}>
            <div style={{ fontSize: 44 }} aria-hidden>
              <Drawn name="party" size={60} className="pop" />
            </div>
            <b>Conversation terminée</b>
            <p className="muted">
              {score} / {dialogue.turns.length} bonnes réponses
            </p>
            <button
              className="btn block"
              style={{ marginBottom: 8 }}
              onClick={() => {
                setTurn(0)
                setMine([])
                setScore(0)
                setPicked(null)
                setRevealed(new Set())
                setOptFr(false)
              }}
            >
              Rejouer
            </button>
            <button className="btn ghost block" onClick={onBack}>
              Retour aux conversations
            </button>
          </div>
        )}
        <div ref={end} />
      </div>
    </div>
  )
}
