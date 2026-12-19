import { TramTrack } from './TramTrack'
import { prefetchMnemos } from '../platform/mnemo'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  addPending,
  answer as applyAnswer,
  applyTriage,
  introducedCount,
  markIntroduced,
  markExtraDone,
  markMatchDone,
  markReminded,
  peekStep,
  progress,
  skipStep,
  type SessionState,
  type LessonExtra,
  type SItem,
  type Step,
} from '../core/session'
import { buildExercise, canCloze, canOrder, chooseType, distractorLevel, type Exercise } from '../core/exercises'
import { mulberry32 } from '../core/rng'
import { imageOf, trapOf } from '../core/images'
import type { ExerciseType, Item } from '../core/types'
import type { FlashQ } from '../core/lessonVerbs'
import type { CardRecord, Mastery } from '../core/srs'
import { dayKey, getCards, getDifficulties, getProgress, getStats, newWordsLeft, nextNewIds, recordAnswer, recordFinished, recordIntro, recordLesson, recordPracticed, saveSession, streakWeek, undoAnswer, type AnswerUndo } from '../data/repo'
import { isPaused, onPauseChange, pause, resume } from '../platform/pause'
import { VerbQuestion, type VerbAnswer } from './VerbQuestion'
import { GoalChip, GoalIntro, goalIntroOn, VerbLearn, VerbRecite } from './VerbLearn'
import { recordVerbAnswer } from './slips'
import { Flash, flashPoints, type FlashScore } from './Flash'
import { Listen } from './Listen'
import { Sprint } from './Sprint'
import { Ear } from './Ear'
import { db } from '../data/db'
import { sttSupported } from '../platform/stt'
import { recorderSupported } from '../platform/recorder'
import { canSpeak, stop as stopAudio } from '../platform/tts'
import { haptic, sfx } from '../platform/feedback'
import { useApp } from './context'
import { ChoiceExercise, chosenItem, FeedbackSheet, IntroCard, itemContext, MatchExercise, OrderExercise, SayExercise, SpeakExercise, TypeExercise, type Result } from './Exercises'
import { IconClose } from './icons'
import { preloadAnim } from './Lottie'
import { AzulejoSeal, CountUp, TileBurst, useMotion } from './Motion'
import { TutorButton } from './Tutor'
import { Drawn } from './Drawn'
import { Flame } from './Flame'
import { Nata } from './Nata'
import { StreakCelebration } from './StreakCelebration'
import { hintLevel, hintPoints } from '../core/hint'
import { hasPhrase, phraseSlot, unknownWords } from '../core/phrase'
import { loadLemmas, makeAnnotator, type Annotator } from '../core/lemmas'
import { getAiKey, isOffline } from '../platform/ai'
import { PhraseExercise } from './Phrase'

interface Props {
  initial: SessionState
  onExit: () => void
  onStartLearn: (target: number) => void
  onStartLesson: () => void
}

export function SessionScreen({ initial, onExit, onStartLearn, onStartLesson }: Props) {
  const { catalog, settings } = useApp()
  const [state, setState] = useState<SessionState>(initial)
  const [cards, setCards] = useState<Map<string, CardRecord>>(new Map())
  const [result, setResult] = useState<Result | null>(null)
  const [pending, setPending] = useState<SessionState | null>(null)
  const [forced, setForced] = useState<ExerciseType | null>(null)
  const [error, setError] = useState<string | null>(null)
  /** Première leçon du jour : une manche de conjugaison d'une minute avant l'écran de fin. */
  const startedAt = useRef(Date.now())
  const stats = useRef({ correct: 0, wrong: 0, learned: 0, reviewed: 0, practiced: 0, xp: 0, bestCombo: 0 })
  // Habillage : points d'expérience et séries de bonnes réponses (affichage seulement).
  const [combo, setCombo] = useState(0)
  const [xp, setXp] = useState(0)
  const [comboShow, setComboShow] = useState<{ n: number; key: number } | null>(null)
  // « +10 » qui monte vers le compteur de pastéis de nata (la récompense de Fala), et petit saut du tram à chaque bonne réponse.
  const [xpFloat, setXpFloat] = useState<{ pts: number; key: number } | null>(null)
  const [hops, setHops] = useState(0)

  // Mots difficiles au début de la séance, pour annoncer à la fin ceux qui en sont sortis.
  const hardBefore = useRef<Set<string> | null>(null)
  const [hardSet, setHardSet] = useState<Set<string>>(new Set())
  // Niveau de mémoire au début, pour annoncer les mots passés en long terme.
  const levelBefore = useRef<Map<string, Mastery> | null>(null)

  // Pour ne jamais demander de traduire une phrase avec un mot jamais appris (core/phrase.ts).
  const annotator = useRef<Annotator | null>(null)
  useEffect(() => {
    getCards().then(setCards)
    loadLemmas(import.meta.env.BASE_URL)
      .then((ix) => (annotator.current = makeAnnotator(ix, catalog.byId)))
      .catch(() => undefined)
    getProgress().then((p) => {
      hardBefore.current = new Set([...p.diff].filter(([, x]) => x.hard).map(([id]) => id))
      setHardSet(hardBefore.current)
      levelBefore.current = new Map([...p.memory].map(([id, m]) => [id, m.level]))
    })
    preloadAnim('star', 'fire')
  }, [])

  // Sauvegarde de la session à chaque étape : on peut quitter n'importe quand.
  useEffect(() => {
    saveSession(state).catch((e) => setError(String(e)))
  }, [state])

  // Ajoute des mots au fur et à mesure (mode « sans limite » ou réserve trop courte).
  const exhausted = useRef(false)
  useEffect(() => {
    if (state.mode !== 'learn' || exhausted.current || state.pending.length >= 3) return
    if (introducedCount(state) + state.pending.length >= state.target) return
    const exclude = new Set([...state.items.map((i) => i.id), ...state.pending])
    getCards().then((c) => {
      const more = nextNewIds(c, catalog, 10, {}, exclude)
      if (more.length) setState((s) => addPending(s, more))
      else exhausted.current = true
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.pending.length, state.mode, catalog])

  const step: Step = useMemo(() => peekStep(state), [state])

  // « Je ne peux pas écouter / parler » : 15 minutes sans son ou sans micro (bandeau pour réactiver).
  const [pauses, setPauses] = useState(0)
  useEffect(() => onPauseChange(() => setPauses((n) => n + 1)), [])

  const caps = useMemo(
    () => ({
      audio: canSpeak() && !isPaused('audio'),
      speech: settings.speechExercises && (sttSupported() || recorderSupported()) && !isPaused('mic'),
      typing: settings.typingExercises,
      voice: !isPaused('mic'),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [settings, state.step, pauses],
  )

  /** La phrase portugaise n'a que des mots appris (ou « trop faciles »), en plus du mot travaillé. */
  const phraseFits = (pt: string, id: string) => {
    if (testForcedPhrase()) return true
    const an = annotator.current
    if (!an) return false
    return unknownWords(pt, an, (w) => w === id || !!cards.get(w)?.learnedAt || !!cards.get(w)?.easy).length === 0
  }
  /** Mots appris donnés à Sardi pour inventer une phrase (les formes conjuguées viennent de leur verbe). */
  const learnedWords = () =>
    catalog.items
      .filter((it) => it.kind !== 'forme' && (cards.get(it.id)?.learnedAt || cards.get(it.id)?.easy))
      .map((it) => it.pt)
      .sort(() => Math.random() - 0.5)
      .slice(0, 300)

  const exercise: Exercise | null = useMemo(() => {
    if (step.kind !== 'exercise') return null
    const item = catalog.byId.get(step.id)
    const si = state.items.find((i) => i.id === step.id)
    if (!item || !si) return null
    const rng = mulberry32(state.createdAt + state.step * 101)
    const stability = cards.get(item.id)?.fsrs.stability ?? 0
    // Traduire une phrase : remplace le premier exercice d'un mot déjà bien appris (core/phrase.ts),
    // si la phrase d'exemple n'a que des mots appris, ou si Sardi peut en inventer une avec eux.
    const sourceOk = !!annotator.current && (phraseFits(item.ex.pt, item.id) || (!!getAiKey() && !isOffline()))
    const phrase = !forced && phraseSlot(state, si, item, cards.get(item.id), caps.typing || (caps.voice && caps.speech), new Date(), sourceOk)
    const type = forced ?? testForcedType(item) ?? (phrase ? 'phrase' : chooseType(item, si, stability, caps, rng))
    const learned = new Set([...cards.values()].filter((c) => c.learnedAt).map((c) => c.id))
    return buildExercise(type, item, catalog.items, rng, catalog.paradigms, learned, distractorLevel(si.isNew, stability))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, forced, catalog])

  // Dernière erreur enregistrée, qu'on peut encore effacer (« Erreur de manip »).
  // Promesse : l'enregistrement de la réponse peut ne pas être fini quand on touche le bouton.
  type Wrong = { undo: AnswerUndo; before: SessionState; id: string; type: string }
  const lastWrong = useRef<Promise<Wrong | null>>(Promise.resolve(null))

  const shownAt = useRef(Date.now())
  useEffect(() => {
    shownAt.current = Date.now()
  }, [exercise])

  /** Points, série de bonnes réponses et sons (même habillage pour les mots et les verbes). */
  const award = (correct: boolean, near = false, hints = 0) => {
      if (correct && hints > 0) {
        // Trouvé avec un indice : moins de pastéis (5, puis 2), et la série ne grandit pas.
        // Avec plusieurs indices, le mot n'était pas su : la série s'arrête, sans son d'erreur.
        const pts = hintPoints(hints)
        if (hints === 1) stats.current.correct++
        else {
          stats.current.wrong++
          setCombo(0)
        }
        setXp((x) => x + pts)
        setXpFloat({ pts, key: Date.now() })
        setHops((h) => h + 1)
        stats.current.xp += pts
        if (settings.sound) sfx.almost()
        if (settings.haptics) haptic('almost')
        return
      }
      if (correct) {
        stats.current.correct++
        const c = combo + 1
        const pts = 10 + (c >= 3 ? 5 : 0)
        setCombo(c)
        setXp((x) => x + pts)
        setXpFloat({ pts, key: Date.now() })
        setHops((h) => h + 1)
        stats.current.xp += pts
        stats.current.bestCombo = Math.max(stats.current.bestCombo, c)
        const milestone = c === 3 || c === 5 || c % 10 === 0
        if (milestone) setComboShow({ n: c, key: Date.now() })
        if (settings.sound) {
          if (milestone) sfx.combo()
          else if (near) sfx.almost()
          else sfx.correct(c)
        }
        if (settings.haptics) haptic(milestone ? 'combo' : near ? 'almost' : 'correct')
      } else {
        stats.current.wrong++
        setCombo(0)
        if (settings.sound) sfx.wrong()
        if (settings.haptics) haptic('wrong')
      }
  }

  const onResult = useCallback(
    async (r: Result) => {
      if (!exercise) return
      const ms = r.ms ?? Date.now() - shownAt.current
      setResult(r)
      award(r.correct, r.quality === 'near', r.hints ?? 0)
      // Deux indices ou plus : le mot compte comme raté pour la mémoire (voir core/hint.ts).
      const hints = r.hints ?? 0
      const known = r.correct && hintLevel(hints) !== 'heavy'
      // Prononciation au micro : un objectif à part, qui ne compte pas pour la mémoire du mot.
      const neutral = exercise.type === 'speak'
      const eff = neutral ? { state: skipStep(state, exercise.item.id, exercise.type) } : applyAnswer(state, exercise.item.id, r.correct, ms, exercise.type, hints)
      if (exercise.type === 'phrase') eff.state = { ...eff.state, phrases: [...(state.phrases ?? []), state.step] }
      // La réponse est enregistrée tout de suite : on sauvegarde aussi l'état qui en tient compte,
      // sinon quitter avant « Continuer » ferait compter la même réponse deux fois à la reprise.
      saveSession(eff.state).catch((e) => setError(String(e)))
      let settle: (w: Wrong | null) => void = () => undefined
      lastWrong.current = new Promise((res) => (settle = res))
      let wrong: Wrong | null = null
      try {
        const practice = neutral || isPractice(state, exercise.item.id)
        const undo = await recordAnswer(exercise.item.id, exercise.type, known, ms, r.given, new Date(), practice)
        // Une erreur que l'on n'a pas jugée soi-même peut être une erreur de manip ou un micro qui a mal compris.
        if (!r.correct && !r.selfAssessed && !r.gaveUp) wrong = { undo, before: state, id: exercise.item.id, type: exercise.type }
        if (!('finished' in eff) || !eff.finished) {
          // rien à enregistrer de plus
        } else if (practice) {
          // Leçon d'entraînement : le planning des révisions ne bouge pas.
          await recordPracticed()
          stats.current.practiced++
        } else {
          const rec = await recordFinished(eff.finished)
          setCards((m) => new Map(m).set(rec.id, rec))
          if (eff.finished.isNew) stats.current.learned++
          else stats.current.reviewed++
        }
      } catch (e) {
        setError('Erreur d’enregistrement : ' + String(e))
      }
      setPending(eff.state)
      settle(wrong)
    },
    [exercise, state, settings, combo],
  )

  /** « Erreur de manip » : la réponse fausse est effacée, le mot attend juste un peu. */
  const undoWrong = useCallback(async () => {
    const w = await lastWrong.current
    if (!w) return
    lastWrong.current = Promise.resolve(null)
    await undoAnswer(w.undo).catch((e) => setError('Erreur d’enregistrement : ' + String(e)))
    stats.current.wrong = Math.max(0, stats.current.wrong - 1)
    const st = skipStep(w.before, w.id, w.type)
    saveSession(st).catch((e) => setError(String(e)))
    setPending(st)
  }, [])

  const next = useCallback(() => {
    stopAudio()
    if (settings.sound) sfx.next()
    if (settings.haptics) haptic('next')
    setResult(null)
    setForced(null)
    if (pending) {
      // Mots marqués « Trop facile » : ils sortent aussi de la séance en cours.
      const easy = easyIds.current
      setState(easy.size ? { ...pending, items: pending.items.map((i) => (easy.has(i.id) ? { ...i, done: true } : i)) } : pending)
    }
    setPending(null)
  }, [pending, settings.sound])
  const easyIds = useRef(new Set<string>())
  const onEasy = useCallback((id: string, easy: boolean) => {
    if (easy) easyIds.current.add(id)
    else easyIds.current.delete(id)
  }, [])

  // Avance automatiquement après une bonne réponse (réglage).
  useEffect(() => {
    if (!result?.correct || !settings.autoAdvance || !pending || result.speech || result.selfAssessed || result.hints || result.phrase) return
    // Jamais quand il y a quelque chose à lire : remarque (accents, faute de frappe), phrase complète ou note.
    if (result.quality === 'accents' || result.quality === 'typo' || result.quality === 'near' || exercise?.item.note || ['cloze', 'conj', 'order'].includes(exercise?.type ?? '')) return
    const t = setTimeout(next, 1100)
    return () => clearTimeout(t)
  }, [result, pending, settings.autoAdvance, next, exercise])

  const onIntro = async (id: string) => {
    stopAudio()
    if (settings.sound) sfx.next()
    if (settings.haptics) haptic('next')
    await recordIntro(id).catch(() => undefined)
    setState((s) => markIntroduced(s, id))
  }

  // Les bulles « +natas » et « série » disparaissent d'elles-mêmes.
  useEffect(() => {
    if (!comboShow) return
    const t = setTimeout(() => setComboShow(null), 1550)
    return () => clearTimeout(t)
  }, [comboShow])
  useEffect(() => {
    if (!xpFloat) return
    const t = setTimeout(() => setXpFloat(null), 800)
    return () => clearTimeout(t)
  }, [xpFloat])

  const exit = () => {
    stopAudio()
    onExit()
  }

  /** Question de verbe de la leçon : enregistrée dans les cartes de verbes (planning partagé avec l'onglet Verbes). */
  const onVerbDone = async (index: number, e: Extract<LessonExtra, { kind: 'verb' }>, a: VerbAnswer) => {
    award(a.ok)
    try {
      await recordVerbAnswer(e.item, a, catalog.items, a.mode === 'choix' ? 'choix' : 'oral')
    } catch (err) {
      setError('Erreur d’enregistrement : ' + String(err))
    }
    stopAudio()
    setState((s) => markExtraDone(s, index))
  }
  const onFlashDone = (index: number, sc: FlashScore) => {
    stats.current.correct += sc.ok
    stats.current.wrong += sc.total - sc.ok
    const pts = flashPoints(sc)
    stats.current.xp += pts
    setXp((x) => x + pts)
    setState((s) => markExtraDone(s, index))
  }
  // Sprint de mots solides : de la fluidité, pas un test de mémoire. Il ne compte pas dans le taux de
  // réussite du jour ; 2 pastéis par mot reconnu (on en reconnaît beaucoup en 30 secondes).
  const onSprintDone = (index: number, sc: FlashScore) => {
    const pts = sc.ok * 2
    stats.current.xp += pts
    setXp((x) => x + pts)
    setState((s) => markExtraDone(s, index))
  }
  const flashAt = useRef<{ index: number; k: number }>({ index: -1, k: 0 })
  const nextFlash = (index: number, qs: FlashQ[]) => () => {
    if (flashAt.current.index !== index) flashAt.current = { index, k: 0 }
    return qs[flashAt.current.k++] ?? null
  }

  // Leçon à objectif (19/12) : Sardi annonce l'objectif avant le premier exercice.
  if (state.goal && !state.goalShown && step.kind !== 'done' && goalIntroOn())
    return (
      <div className={`session${settings.animations ? '' : ' no-anim'}`}>
        <GoalIntro goal={state.goal} onStart={() => setState((s) => ({ ...s, goalShown: true }))} />
      </div>
    )
  if (step.kind === 'done') {
    return <DoneScreen state={state} hardBefore={hardBefore.current} levelBefore={levelBefore.current} stats={stats.current} minutes={(Date.now() - startedAt.current) / 60000} onExit={exit} onStartLearn={onStartLearn} onStartLesson={onStartLesson} />
  }

  const p = progress(state)
  const pct = Math.round((p.done / p.total) * 100)
  const stageKey = `${state.step}-${step.kind}-${'id' in step ? step.id : ''}-${forced ?? ''}`

  return (
    <div className={`session${settings.animations ? '' : ' no-anim'}`}>
      <div className="session-top">
        <button className="icon-btn" onClick={exit} aria-label="Quitter la session (ta progression est enregistrée)">
          <IconClose />
        </button>
        <span className="small muted session-count">
          {state.mode === 'learn' ? `${introducedCount(state)} mot${introducedCount(state) > 1 ? 's' : ''}` : `${state.items.filter((i) => i.done).length}/${progressCount(state)}`}
        </span>
        {/* Place toujours réservée pour Sardi : rien ne bouge quand elle apparaît ou disparaît. */}
        <span className="tutor-slot">
          {exercise && !result && (
            <TutorButton
              context={`${itemContext(exercise.item, `En plein exercice (${exercise.type}) : ne donne pas la réponse, seulement un indice si l’élève le demande`)}`}
            />
          )}
        </span>
        <span className="xp-wrap">
          <span key={xp} className={`xp-chip${xp > 0 ? ' bump' : ''}`} aria-label={`${xp} pastéis de nata`}>
            <Nata className="ic" />
            <b>{xp}</b>
          </span>
          {xpFloat && (
            <span key={xpFloat.key} className={`xp-float${xpFloat.pts > 10 ? ' bonus' : ''}`} aria-hidden>
              +{xpFloat.pts} <Nata className="ic" />
            </span>
          )}
        </span>
      </div>
      {/* Les rails sont la barre de progression : le tram roule jusqu'à la gare. */}
      <TramTrack pct={pct} hops={hops} hot={combo >= 3} />
      {state.goal && <GoalChip goal={state.goal} />}
      {error && <div className="notice err">{error}</div>}
      <PauseBanner key={pauses} />
      <div className={`stage${settings.animations ? ' enter' : ''}`} key={stageKey} style={{ paddingBottom: result ? 220 : 0 }}>
        {(step.kind === 'intro' || step.kind === 'reminder') && catalog.byId.get(step.id) && (
          <IntroCard
            item={catalog.byId.get(step.id)!}
            reminder={step.kind === 'reminder'}
            onNext={() => (step.kind === 'intro' ? onIntro(step.id) : setState((s) => markReminded(s, step.id)))}
          />
        )}
        {step.kind === 'triage' && (
          <TriageScreen
            items={step.ids.map((id) => catalog.byId.get(id)!).filter(Boolean)}
            onDone={(known) => setState((s) => applyTriage(s, known))}
          />
        )}
        {step.kind === 'match' && (
          <MatchExercise
            items={step.ids.map((id) => catalog.byId.get(id)!).filter(Boolean)}
            onDone={async (errors) => {
              if (settings.sound) sfx.correct()
              // Une erreur dans les paires est souvent un mauvais toucher : on ne la compte pas contre le mot.
              for (const id of step.ids) if (!errors.get(id)) await recordAnswer(id, 'match', true, 0, undefined, new Date(), isPractice(state, id)).catch(() => undefined)
              setState((s) => markMatchDone(s))
            }}
          />
        )}
        {step.kind === 'extra' &&
          state.extras?.[step.index] &&
          (() => {
            const e = state.extras![step.index]
            return e.kind === 'verb' ? (
              <VerbQuestion item={e.item} isNew={e.isNew} onDone={(a) => void onVerbDone(step.index, e, a)} />
            ) : e.kind === 'ear' ? (
              <Ear qs={e.qs} onDone={(sc) => onFlashDone(step.index, sc)} />
            ) : e.kind === 'listen' ? (
              <Listen qs={e.qs} title={e.title} onDone={(sc) => onFlashDone(step.index, sc)} />
            ) : e.kind === 'sprint' ? (
              <Sprint qs={e.qs} onDone={(sc) => onSprintDone(step.index, sc)} />
            ) : e.kind === 'learn' ? (
              <VerbLearn pair={e.pair} rule={e.rule} onDone={(sc) => onFlashDone(step.index, sc)} />
            ) : e.kind === 'recite' ? (
              <VerbRecite pairs={e.pairs} onDone={(sc) => onFlashDone(step.index, sc)} />
            ) : (
              <Flash next={nextFlash(step.index, e.qs)} onDone={(sc) => onFlashDone(step.index, sc)} />
            )
          })()}
        {exercise && !result && <WordBadge si={state.items.find((i) => i.id === exercise.item.id)} />}
        {exercise && renderExercise(exercise, !!result, onResult, {
          fits: (pt) => phraseFits(pt, exercise.item.id),
          known: learnedWords,
          // Aucune phrase sans mot jamais vu : le mot passe par son exercice habituel.
          onUnavailable: () => {
            const si = state.items.find((i) => i.id === exercise.item.id)
            if (!si) return
            const stability = cards.get(exercise.item.id)?.fsrs.stability ?? 0
            setForced(chooseType(exercise.item, si, stability, caps, mulberry32(state.createdAt + state.step * 101)))
          },
        }, () => {
          pause('mic')
          setForced(settings.typingExercises ? 'type' : 'fr2pt')
        }, () => {
          pause('audio')
          stopAudio()
          setForced('fr2pt')
        }, (state.items.find((i) => i.id === exercise.item.id)?.correct ?? 0) < 2 && !cards.get(exercise.item.id)?.learnedAt)}
        {step.kind === 'exercise' && !exercise && (
          <div className="notice err">
            Ce mot n’existe plus dans le catalogue.{' '}
            <button className="btn small" onClick={() => setState((s) => applyAnswer(s, step.id, true, 0).state)}>
              Passer
            </button>
          </div>
        )}
      </div>
      {result && exercise && <FeedbackSheet ex={exercise} result={result} onNext={next} onEasy={onEasy} onUndo={!result.correct && !result.selfAssessed && !result.gaveUp ? undoWrong : undefined} chosen={chosenItem(exercise, result.given, catalog.items)} hard={hardSet.has(exercise.item.id)} />}
      {comboShow && (
        <div key={comboShow.key} className={`combo${comboShow.n >= 10 ? ' big' : ''}`} role="status">
          <span className="combo-fire">
            <Flame size={34} />
          </span>
          <span className="combo-text">
            <b>{comboShow.n} d’affilée !</b>
            <small lang="pt-PT">{comboShow.n >= 10 ? 'Imparável !' : comboShow.n >= 5 ? 'Em chamas !' : 'Boa !'}</small>
          </span>
        </div>
      )}
    </div>
  )
}

/** Mot repris pour s'entraîner (leçon libre, ou mot pas encore à réviser dans une leçon). */
function isPractice(s: SessionState, id: string): boolean {
  return !!s.practice || !!s.items.find((i) => i.id === id)?.practice
}

type PhraseHelpers = { fits: (pt: string) => boolean; known: () => string[]; onUnavailable: () => void }

function renderExercise(ex: Exercise, locked: boolean, onResult: (r: Result) => void, phrase: PhraseHelpers, onNoVoice: () => void, onNoAudio: () => void, showWord: boolean) {
  switch (ex.type) {
    case 'order':
      return <OrderExercise ex={ex} locked={locked} onResult={onResult} />
    case 'type':
      return <TypeExercise ex={ex} locked={locked} onResult={onResult} />
    case 'phrase':
      return <PhraseExercise ex={ex} locked={locked} onResult={onResult} {...phrase} />
    case 'say':
    case 'image':
      return <SayExercise ex={ex} locked={locked} onResult={onResult} onNoVoice={onNoVoice} />
    case 'speak':
      return <SpeakExercise ex={ex} locked={locked} onResult={onResult} onSkip={onNoVoice} showWord={showWord} />
    default:
      return <ChoiceExercise ex={ex} locked={locked} onResult={onResult} onNoAudio={ex.type === 'listen' ? onNoAudio : undefined} />
  }
}

function DoneScreen({
  state,
  hardBefore,
  levelBefore,
  stats,
  minutes,
  onExit,
  onStartLearn,
  onStartLesson,
}: {
  state: SessionState
  hardBefore: Set<string> | null
  levelBefore: Map<string, Mastery> | null
  stats: { correct: number; wrong: number; learned: number; reviewed: number; practiced: number; xp: number; bestCombo: number }
  minutes: number
  onExit: () => void
  onStartLearn: (target: number) => void
  onStartLesson: () => void
}) {
  const { settings, catalog } = useApp()
  const [hardChange, setHardChange] = useState<{ cleared: string[]; added: string[] }>({ cleared: [], added: [] })
  const [promoted, setPromoted] = useState<{ long: string[]; maitrise: string[] }>({ long: [], maitrise: [] })
  const [lessonsToday, setLessonsToday] = useState(0)
  const [goalDone, setGoalDone] = useState(false)
  const [newLeft, setNewLeft] = useState(0)
  // Première leçon du jour : la série vient d'augmenter, son écran passe après celui-ci (« Continuer »).
  const [streakUp, setStreakUp] = useState<{ streak: number; week: boolean[] } | null>(null)
  const [showStreak, setShowStreak] = useState(false)
  // Le bouton du bas attend de savoir si la série a augmenté (pas de « Retour » qui se change en « Continuer »).
  const [ready, setReady] = useState(!(state.practice || state.lesson))
  useEffect(() => {
    newWordsLeft(catalog).then(setNewLeft).catch(() => undefined)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => {
    saveSession(null)
    if (state.practice || state.lesson) {
      // Le jour où l'objectif est atteint, son spécial à la place de la fin de leçon (une fois par jour).
      let played = false
      const end = (goal: boolean) => {
        if (played || (!settings.sound && !settings.haptics)) return
        played = true
        const today = dayKey(new Date())
        let first = false
        try {
          first = goal && localStorage.getItem('fala-goal-sound') !== today
          if (first) localStorage.setItem('fala-goal-sound', today)
        } catch {
          /* rien */
        }
        // Le jingle et sa vibration partent ensemble.
        if (settings.sound) {
          if (first) sfx.goal()
          else sfx.complete()
        }
        if (settings.haptics) haptic(first ? 'goal' : 'complete')
      }
      const late = setTimeout(() => end(false), 700)
      recordLesson()
        .then(() => db.days.get(dayKey(new Date())))
        .then((d) => setLessonsToday(d?.lessons ?? 0))
        .then(() => getStats(catalog))
        .then((st) => {
          setGoalDone(st.goal.done)
          clearTimeout(late)
          end(st.goal.done)
          if (st.lessonsToday === 1 && st.streak > 0)
            return streakWeek().then((week) => setStreakUp({ streak: st.streak, week }))
        })
        .catch(() => end(false))
        .finally(() => setReady(true))
    } else {
      if (settings.sound) sfx.complete()
      if (settings.haptics) haptic('complete')
    }
    const ids = new Set(state.items.map((i) => i.id))
    if (levelBefore) {
      getProgress().then((p) => {
        const went = (to: Mastery) => [...ids].filter((id) => p.memory.get(id)?.level === to && levelBefore.get(id) !== to)
        setPromoted({ long: went('long'), maitrise: went('maitrise') })
      })
    }
    if (hardBefore) {
      getDifficulties().then((d) => {
        const now = (id: string) => !!d.get(id)?.hard
        const added = [...ids].filter((id) => !hardBefore.has(id) && now(id))
        setHardChange({
          cleared: [...ids].filter((id) => hardBefore.has(id) && !now(id)),
          added,
        })
        // Astuces de Sardi préparées dès maintenant : prêtes à la prochaine erreur, même hors ligne.
        void prefetchMnemos(added.map((id) => catalog.byId.get(id)).filter((x): x is Item => !!x))
      })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const words = (ids: string[]) =>
    ids
      .map((id) => catalog.byId.get(id)?.pt)
      .filter(Boolean)
      .join(', ')
  const total = stats.correct + stats.wrong
  const rate = total ? Math.round((stats.correct / total) * 100) : 100
  const perfect = stats.wrong === 0 && total >= 4
  const motion = useMotion()
  const tiles = state.items.filter((i) => catalog.byId.has(i.id))
  return (
    <div className={`session${motion ? '' : ' no-anim'}`}>
      <div className="done-screen stage">
        <div className="trophy">
          {motion && <TileBurst count={perfect ? 24 : 16} />}
          <AzulejoSeal perfect={perfect} />
          {perfect && (
            <span className="ribbon" lang="pt-PT">
              Sem erros !
            </span>
          )}
        </div>
        <h1 className="done-title" style={{ margin: 0 }}>{state.practice || state.lesson ? 'Leçon terminée !' : state.mode === 'review' ? 'Révisions terminées !' : 'Session terminée !'}</h1>
        <p className="muted" style={{ fontWeight: 600 }}>
          {state.lesson
            ? lessonSummary(stats, lessonsToday)
            : state.practice
            ? `${stats.practiced} mot${stats.practiced > 1 ? 's' : ''} retravaillé${stats.practiced > 1 ? 's' : ''}${lessonsToday > 0 ? ` · ${lessonsToday}${lessonsToday > 1 ? 'e' : 're'} leçon du jour` : ''}`
            : state.mode === 'review'
            ? `${state.items.filter((i) => !i.isNew).length} mot(s) révisé(s)`
            : `${stats.learned} nouveau(x) mot(s) appris`}
          {stats.bestCombo >= 3 ? ` · meilleure série : ${stats.bestCombo}` : ''}
        </p>
        <div className="done-stats">
          <div className="done-stat sun">
            <div>
              <Nata className="ic" />
              Pastéis de nata
            </div>
            <div>
              <CountUp to={stats.xp} delay={500} />
            </div>
          </div>
          <div className="done-stat mint">
            <div>Précision</div>
            <div>
              <CountUp to={rate} delay={620} suffix=" %" />
            </div>
          </div>
          <div className="done-stat blue">
            <div>Temps</div>
            <div>{Math.max(1, Math.round(minutes))} min</div>
          </div>
        </div>
        {tiles.length > 0 && (
          <div className="word-tiles" aria-label="Les mots de cette séance">
            {tiles.map((it, i) => (
              <span key={it.id} className={`word-tile${it.errors ? ' shaky' : ''}`} style={{ ['--i' as string]: i }} lang="pt-PT" title={it.errors ? 'À revoir : au moins une erreur' : 'Réussi'}>
                {catalog.byId.get(it.id)!.pt}
              </span>
            ))}
          </div>
        )}
        {promoted.maitrise.length > 0 && (
          <div className="notice ok promo" style={{ textAlign: 'left', marginTop: 16 }} role="status">
            <b>Maîtrisé{promoted.maitrise.length > 1 ? 's' : ''} :</b> <span lang="pt-PT">{words(promoted.maitrise)}</span>.
          </div>
        )}
        {promoted.long.length > 0 && (
          <div className="notice ok promo" style={{ textAlign: 'left', marginTop: 16 }} role="status">
            <b>Passé{promoted.long.length > 1 ? 's' : ''} en long terme :</b> <span lang="pt-PT">{words(promoted.long)}</span>.
          </div>
        )}
        {hardChange.cleared.length > 0 && (
          <div className="notice ok promo" style={{ textAlign: 'left', marginTop: 16 }} role="status">
            <b>Tu les connais maintenant :</b> <span lang="pt-PT">{words(hardChange.cleared)}</span>.
          </div>
        )}
        {hardChange.added.length > 0 && (
          <div className="notice info small" style={{ textAlign: 'left', marginTop: 12 }}>
            <b>Ajouté{hardChange.added.length > 1 ? 's' : ''} aux mots difficiles :</b> <span lang="pt-PT">{words(hardChange.added)}</span>.
          </div>
        )}
        {goalDone && (
          <div className="notice ok promo" style={{ marginTop: 16 }} role="status">
            <b>Objectif du jour atteint.</b>
          </div>
        )}
        {(state.practice || state.lesson) && ready && !streakUp && (
          <button className="btn block cta" style={{ marginTop: 16 }} onClick={onStartLesson}>
            Encore une leçon
          </button>
        )}
        {!state.lesson && !state.practice && newLeft > 0 && (
        <div className="card" style={{ textAlign: 'left', marginTop: 16 }}>
          <b>{state.mode === 'review' ? 'On continue avec de nouveaux mots ?' : 'Encore quelques mots ?'}</b>
          <div className="chips" style={{ marginTop: 8 }}>
            {[...[5, 10].filter((n) => n < newLeft), newLeft].map((n) => (
              <button key={n} className="chip" onClick={() => onStartLearn(n)}>
                {n} mots
              </button>
            ))}
          </div>
        </div>
        )}
        <div style={{ marginTop: 'auto', paddingTop: 16, minHeight: 64 }}>
          {!ready ? null : streakUp ? (
            <button className="btn block cta" onClick={() => setShowStreak(true)}>
              Continuer
            </button>
          ) : (
            <button className="btn ghost block" onClick={onExit}>
              Retour à l’accueil
            </button>
          )}
        </div>
      </div>
      {showStreak && streakUp && <StreakCelebration streak={streakUp.streak} week={streakUp.week} onMore={onStartLesson} onExit={onExit} />}
    </div>
  )
}

/** Nombre de mots de la séance, nouveaux mots encore à venir compris. */
function progressCount(s: SessionState): number {
  return s.items.length + Math.max(0, Math.min(s.target - introducedCount(s), s.pending.length))
}

/** Tests de bout en bout : forcer un type d'exercice (rare en vrai) quand le mot s'y prête. */
function testForcedType(item: Item): ExerciseType | undefined {
  const w = window as unknown as { __FALA_TEST__?: boolean; __FALA_FORCE_EX__?: ExerciseType }
  const t = w.__FALA_TEST__ ? w.__FALA_FORCE_EX__ : undefined
  if (!t || item.kind === 'forme') return undefined
  if (t === 'order' && !canOrder(item)) return undefined
  if (t === 'cloze' && !canCloze(item)) return undefined
  if (t === 'image' && !imageOf(item.id)) return undefined
  if (t === 'trap' && !trapOf(item.id)) return undefined
  if (t === 'phrase' && !hasPhrase(item)) return undefined
  return t
}

/** Tests de bout en bout : phrase forcée, sans vérifier que ses mots sont appris. */
function testForcedPhrase(): boolean {
  const w = window as unknown as { __FALA_TEST__?: boolean; __FALA_FORCE_EX__?: ExerciseType }
  return !!w.__FALA_TEST__ && w.__FALA_FORCE_EX__ === 'phrase'
}

/** Nouveau mot, révision à chaud (vu il y a quelques heures) ou premier rappel après la nuit. */
function WordBadge({ si }: { si?: SItem }) {
  if (!si) return null
  if (si.known) return <div className="new-badge known">Déjà connu ?</div>
  if (si.isNew) return <div className="new-badge">Nouveau mot</div>
  if (si.hot) return <div className="new-badge hot">À chaud</div>
  if (si.wake && si.correct + si.errors === 0) return <div className="new-badge wake">Après la nuit</div>
  return null
}

function lessonSummary(stats: { learned: number; reviewed: number; practiced: number }, lessonsToday: number): string {
  const old = stats.reviewed + stats.practiced
  return [
    old > 0 ? `${old} mot${old > 1 ? 's' : ''} revu${old > 1 ? 's' : ''}` : '',
    stats.learned > 0 ? `${stats.learned} nouveau${stats.learned > 1 ? 'x' : ''} mot${stats.learned > 1 ? 's' : ''}` : '',
    lessonsToday > 0 ? `${lessonsToday}${lessonsToday > 1 ? 'e' : 're'} leçon du jour` : '',
  ]
    .filter(Boolean)
    .join(' · ')
}

/** Son ou micro coupés pour 15 minutes : on peut les réactiver d'un toucher. */
function PauseBanner() {
  const off = (['audio', 'mic'] as const).filter((k) => isPaused(k))
  if (!off.length) return null
  return (
    <div className="pause-banner" role="status">
      {off.map((k) => (
        <button key={k} className="pause-chip" onClick={() => resume(k)}>
          {k === 'audio' ? <><Drawn name="mute" className="ic" />Sans son</> : <><Drawn name="nomic" className="ic" />Sans micro</>} · <u>Réactiver</u>
        </button>
      ))}
    </div>
  )
}

/**
 * « Je connais déjà » : avant les nouveaux mots de la leçon, on coche ceux qu'on sait déjà.
 * Chacun sera vérifié par un rappel de mémoire ; les autres sont appris normalement.
 */
function TriageScreen({ items, onDone }: { items: Item[]; onDone: (known: string[]) => void }) {
  const [known, setKnown] = useState<Set<string>>(new Set())
  const toggle = (id: string) =>
    setKnown((k) => {
      const n = new Set(k)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })
  return (
    <>
      <div className="ex-label">Tes prochains mots</div>
      <div className="ex-title">Touche ceux que tu connais déjà.</div>
      <div className="triage-list" role="group" aria-label="Prochains mots">
        {items.map((it) => {
          const on = known.has(it.id)
          return (
            <button key={it.id} className={`triage-item${on ? ' on' : ''}`} aria-pressed={on} onClick={() => toggle(it.id)}>
              <span className="triage-check" aria-hidden>
                {on ? '✓' : ''}
              </span>
              <span className="triage-words">
                <b lang="pt-PT">{it.pt}</b>
                <span>{it.fr}</span>
              </span>
            </button>
          )
        })}
      </div>
      <button className="btn block" style={{ marginTop: 'auto' }} onClick={() => onDone([...known])}>
        {known.size ? `Vérifier ${known.size} mot${known.size > 1 ? 's' : ''} et continuer` : 'Je ne les connais pas, on continue'}
      </button>
    </>
  )
}
