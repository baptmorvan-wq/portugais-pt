// Leçons à objectif (19/12) : l'écran où Sardi annonce l'objectif, l'apprentissage d'un verbe à
// un temps (règle si nouvelle, tableau, oreille, reconstruire, réciter) et la récitation du lendemain.
// Un verbe est appris avant d'être pratiqué : jamais de « forme nouvelle » découverte en plein exercice.
import { useEffect, useMemo, useState } from 'react'
import { verbData, type VerbData } from '../core/verbs'
import { FP, I, P, PS } from '../core/lessonVerbs'
import { pairForms, type LessonGoal, type VerbPair } from '../core/verbGoal'
import { allUnits, markUnitSeen } from '../core/units'
import { cardIdFor, isFast, PERSONS_FR, type DrillItem } from '../core/verbDrill'
import { mulberry32, shuffle } from '../core/rng'
import { recordVerbCard } from '../data/repo'
import { canSpeak, stop as stopAudio } from '../platform/tts'
import { isPaused, pause } from '../platform/pause'
import { sfx } from '../platform/feedback'
import { AudioButton, useSpeak } from './Audio'
import { ConjForm } from './Verbs'
import { DrillCard, MODE_KEY, type Mode } from './VerbsScreen'
import { Sardi } from './Sardi'
import { useApp } from './context'
import type { FlashScore } from './Flash'

const TEST = typeof window !== 'undefined' && !!(window as unknown as { __FALA_TEST__?: boolean }).__FALA_TEST__

const TENSE_AU: Record<string, string> = { [P]: 'au présent', [PS]: 'au passé', [FP]: 'au futur proche', [I]: 'à l’imparfait' }

/** « fazer au passé » */
export function pairLabel(pair: VerbPair): string {
  return `${pair.inf} ${TENSE_AU[pair.tense] ?? pair.tense.toLowerCase()}`
}

/** Titre et sous-titre de l'objectif, pour l'écran de Sardi, le bandeau et l'accueil. */
export function goalText(goal: LessonGoal, data: VerbData = verbData()): { title: string; sub: string } {
  if (goal.kind === 'verb') {
    const v = data.verbs[goal.inf]
    const forms = v ? (pairForms(data, v, goal.tense) ?? []) : []
    const sample = [...new Set([forms[0], forms[2], forms[3]].filter(Boolean))].join(' · ')
    return { title: pairLabel(goal), sub: `${v?.fr ? `${v.fr.toLowerCase()} · ` : ''}${sample}` }
  }
  if (goal.kind === 'words') return { title: `${goal.n} nouveau${goal.n > 1 ? 'x' : ''} mot${goal.n > 1 ? 's' : ''}`, sub: 'et tes révisions du jour' }
  if (goal.kind === 'listen') return { title: 'Écoute', sub: 'une histoire et l’oreille portugaise' }
  return { title: 'Révisions', sub: 'tes mots et tes verbes à revoir' }
}

/** Écran d'objectif : coupé sous Playwright (comme les didacticiels), sauf si un test le demande. */
export function goalIntroOn(): boolean {
  if (typeof navigator !== 'undefined' && navigator.webdriver) return localStorage.getItem('fala.goals.test') === '1'
  return true
}

/** Sardi arrive en nageant et annonce l'objectif de la leçon. Toucher n'importe où pour commencer. */
export function GoalIntro({ goal, onStart }: { goal: LessonGoal; onStart: () => void }) {
  const { settings } = useApp()
  const { title, sub } = goalText(goal)
  const [said, setSaid] = useState<string | null>(null)
  useEffect(() => {
    if (settings.sound) sfx.tutoSwim()
    const t = setTimeout(() => {
      setSaid(title)
      if (settings.sound) sfx.tutoBlub()
    }, 650)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return (
    <div className="goal-intro" onClick={onStart} role="dialog" aria-label={`Dans cette leçon : ${title}`}>
      <div className="goal-sardi">
        <Sardi size={150} says={said} />
      </div>
      <div className={`goal-bubble${said ? ' on' : ''}`}>
        <div className="goal-kicker">{goal.kind === 'verb' ? 'Dans cette leçon, on apprend' : 'Dans cette leçon'}</div>
        <div className="goal-title" lang={goal.kind === 'verb' ? 'pt-PT' : undefined}>
          {title}
        </div>
        <div className="goal-sub">{sub}</div>
      </div>
      <button
        className="btn block cta goal-go"
        onClick={(e) => {
          e.stopPropagation()
          onStart()
        }}
      >
        C’est parti
      </button>
    </div>
  )
}

/** Rappel discret de l'objectif pendant la leçon. */
export function GoalChip({ goal }: { goal: LessonGoal }) {
  const { title } = goalText(goal)
  return (
    <div className="goal-chip" aria-label={`Objectif de la leçon : ${title}`}>
      <span className="goal-chip-k">Objectif</span> <b>{title}</b>
    </div>
  )
}

function pronOf(data: VerbData, p: number): string {
  return data.sayPronouns?.[p] ?? ''
}

function verbMode(): Mode {
  return localStorage.getItem(MODE_KEY) === 'ecrit' || isPaused('mic') ? 'ecrit' : 'oral'
}

/** Personnes dont la forme est unique dans le tableau (sinon « qui parle ? » n'a pas une seule réponse). */
function uniquePersons(forms: string[]): number[] {
  return [0, 1, 2, 3, 4].filter((p) => forms.filter((f) => f === forms[p]).length === 1)
}

type LearnStep = 'rule' | 'table' | 'ear' | 'build' | 'recite'

/** Apprendre un verbe à un temps, en un peu plus d'une minute. */
export function VerbLearn({ pair, rule, onDone }: { pair: VerbPair; rule?: string; onDone: (sc: FlashScore) => void }) {
  const data = verbData()
  const v = data.verbs[pair.inf]
  const forms = useMemo(() => pairForms(data, v, pair.tense) ?? [], [pair.inf, pair.tense])
  const unit = rule ? allUnits(data).find((u) => u.id === rule) : undefined
  const rng = useMemo(() => mulberry32(Date.now() & 0xffffffff), [])
  const earPs = useMemo(() => shuffle(uniquePersons(forms), rng).slice(0, 3), [forms])
  const buildPs = useMemo(() => shuffle([0, 1, 2, 3, 4], rng).slice(0, 3), [forms])
  const [step, setStep] = useState<LearnStep>(unit ? 'rule' : 'table')
  const [k, setK] = useState(0)
  const [score, setScore] = useState<FlashScore>({ ok: 0, total: 0 })
  useEffect(() => {
    if (step === 'rule' && unit) markUnitSeen(unit.id)
  }, [step])
  const after: Record<LearnStep, LearnStep> = { rule: 'table', table: earPs.length >= 2 ? 'ear' : 'build', ear: 'build', build: 'recite', recite: 'recite' }
  const next = () => {
    stopAudio()
    setK(0)
    setStep(after[step])
  }
  const counted = (ok: boolean) => setScore((s) => ({ ok: s.ok + (ok ? 1 : 0), total: s.total + 1 }))
  const head = (
    <div className="learn-head">
      <span className="ex-label">Nouveau verbe</span>
    </div>
  )

  if (step === 'rule' && unit)
    return (
      <div className="verb-learn">
        {head}
        <h1>La règle</h1>
        <div className="card unit-rule-card">
          <b>{unit.name}</b>
          <p className="unit-rule-text">{unit.rule}</p>
          {unit.fr && <p className="small muted unit-fr">{unit.fr}</p>}
        </div>
        <button className="btn block" style={{ marginTop: 12 }} onClick={next}>
          Continuer
        </button>
      </div>
    )

  if (step === 'table')
    return (
      <div className="verb-learn">
        {head}
        <h1>Lis et écoute</h1>
        <div className="card learn-table">
          <div className="small muted">
            <b lang="pt-PT">{v.inf}</b> ({v.fr.toLowerCase()}) {TENSE_AU[pair.tense] ?? ''}
          </div>
          {forms.map((f, p) => (
            <div key={p} className="learn-row">
              <span className="pers">{pronOf(data, p)}</span>
              <span lang="pt-PT">
                <ConjForm form={f} person={p} />
              </span>
              <span className="small muted learn-fr">{PERSONS_FR[p]}</span>
              <AudioButton text={`${pronOf(data, p)} ${f}`} />
            </div>
          ))}
        </div>
        <div className="learn-actions">
          <AudioButton text={forms.map((f, p) => `${pronOf(data, p)} ${f}`).join(', ')} label="Tout écouter" />
          <button className="btn block" onClick={next}>
            Continuer
          </button>
        </div>
      </div>
    )

  if (step === 'ear')
    return (
      <div className="verb-learn">
        {head}
        <EarPerson
          key={k}
          form={forms[earPs[k]]}
          person={earPs[k]}
          onAnswer={(ok) => {
            counted(ok)
            if (k + 1 < earPs.length) setK(k + 1)
            else next()
          }}
        />
      </div>
    )

  if (step === 'build')
    return (
      <div className="verb-learn">
        {head}
        <PickForm
          key={k}
          forms={forms}
          person={buildPs[k]}
          rngSeed={k}
          onAnswer={(ok) => {
            counted(ok)
            if (k + 1 < buildPs.length) setK(k + 1)
            else next()
          }}
        />
      </div>
    )

  return (
    <div className="verb-learn">
      {head}
      <Recite
        pairs={[pair]}
        title="De mémoire"
        lead="Dis chaque forme, puis vérifie."
        onDone={(sc) => onDone({ ok: score.ok + sc.ok, total: score.total + sc.total })}
      />
    </div>
  )
}

/** On entend une forme : qui parle ? (Sans son : la forme est écrite.) */
function EarPerson({ form, person, onAnswer }: { form: string; person: number; onAnswer: (ok: boolean) => void }) {
  const data = verbData()
  const say = useSpeak()
  const [noSound, setNoSound] = useState(() => isPaused('audio') || !canSpeak())
  const [picked, setPicked] = useState<number | null>(null)
  useEffect(() => {
    if (!noSound) void say(form).catch(() => setNoSound(true))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const pick = (p: number) => {
    if (picked !== null) return
    setPicked(p)
    setTimeout(() => onAnswer(p === person), 750)
  }
  return (
    <>
      <h1>{noSound ? 'Qui parle ?' : 'Écoute : qui parle ?'}</h1>
      <div className="learn-prompt">
        {noSound ? (
          <b lang="pt-PT" className="learn-form">
            {form}
          </b>
        ) : (
          <AudioButton text={form} big />
        )}
      </div>
      <div className="choices learn-grid">
        {[0, 1, 2, 3, 4].map((p) => (
          <button
            key={p}
            className={`choice${picked !== null ? (p === person ? ' right' : p === picked ? ' wrong' : '') : ''}`}
            data-correct={TEST && p === person ? 'true' : undefined}
            disabled={picked !== null}
            onClick={() => pick(p)}
          >
            <span lang="pt-PT">{pronOf(data, p)}</span> <span className="small muted">({PERSONS_FR[p]})</span>
          </button>
        ))}
      </div>
      {picked !== null && (
        <div className="small muted" style={{ textAlign: 'center', marginTop: 8 }} lang="pt-PT">
          {pronOf(data, person)} <ConjForm form={form} person={person} />
        </div>
      )}
      {!noSound && (
        <button
          className="btn ghost block"
          style={{ marginTop: 12 }}
          onClick={() => {
            pause('audio')
            stopAudio()
            setNoSound(true)
          }}
        >
          Je ne peux pas écouter maintenant
        </button>
      )}
    </>
  )
}

/** Reconstruire : la bonne forme pour cette personne, parmi celles du tableau. */
function PickForm({ forms, person, rngSeed, onAnswer }: { forms: string[]; person: number; rngSeed: number; onAnswer: (ok: boolean) => void }) {
  const data = verbData()
  const say = useSpeak()
  const options = useMemo(() => {
    const rng = mulberry32((Date.now() + rngSeed * 7919) & 0xffffffff)
    const others = shuffle([...new Set(forms.filter((f) => f !== forms[person]))], rng).slice(0, 3)
    return shuffle([forms[person], ...others], rng)
  }, [])
  const [picked, setPicked] = useState<string | null>(null)
  const pick = (f: string) => {
    if (picked !== null) return
    setPicked(f)
    void say(`${pronOf(data, person)} ${forms[person]}`).catch(() => undefined)
    setTimeout(() => onAnswer(f === forms[person]), 900)
  }
  return (
    <>
      <h1>Choisis la bonne forme</h1>
      <div className="learn-prompt">
        <span className="learn-form" lang="pt-PT">
          {pronOf(data, person)} …
        </span>
        <span className="small muted">({PERSONS_FR[person]})</span>
      </div>
      <div className="choices learn-grid">
        {options.map((f) => (
          <button
            key={f}
            className={`choice${picked !== null ? (f === forms[person] ? ' right' : f === picked ? ' wrong' : '') : ''}`}
            data-correct={TEST && f === forms[person] ? 'true' : undefined}
            disabled={picked !== null}
            onClick={() => pick(f)}
            lang="pt-PT"
          >
            {f}
          </button>
        ))}
      </div>
    </>
  )
}

/** Réciter les 5 formes de mémoire, une par une (à voix haute puis vérifier, ou à l'écrit). */
export function Recite({ pairs, title, lead, onDone }: { pairs: VerbPair[]; title: string; lead: string; onDone: (sc: FlashScore) => void }) {
  const data = verbData()
  const items = useMemo<DrillItem[]>(
    () =>
      pairs.flatMap((pair) => {
        const v = data.verbs[pair.inf]
        const forms = v ? pairForms(data, v, pair.tense) : null
        if (!v || !forms) return []
        return forms.map((answer, person) => {
          const { id, kind } = cardIdFor(v, pair.tense, person, data)
          return { inf: pair.inf, tense: pair.tense, person, answer, cardId: id, kind, seen: true }
        })
      }),
    [],
  )
  const [mode, setMode] = useState<Mode>(verbMode)
  const [i, setI] = useState(0)
  const [score, setScore] = useState<FlashScore>({ ok: 0, total: 0 })
  useEffect(() => {
    if (!items.length) onDone(score)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const item = items[i]
  if (!item) return null
  return (
    <>
      <h1>{title}</h1>
      <p className="muted" style={{ marginTop: -6 }}>
        {lead}{' '}
        <span className="small">
          {i + 1} / {items.length}
        </span>
      </p>
      <DrillCard
        key={`${i}-${mode}`}
        item={item}
        mode={mode}
        onNoVoice={() => {
          pause('mic')
          setMode('ecrit')
        }}
        onDone={(g, ok, ms) => {
          stopAudio()
          void recordVerbCard(item.cardId, g, ok, new Date(), { mode, tense: item.tense, ms, fast: isFast(mode, ms) }).catch(() => undefined)
          const sc = { ok: score.ok + (ok ? 1 : 0), total: score.total + 1 }
          setScore(sc)
          if (i + 1 < items.length) setI(i + 1)
          else onDone(sc)
        }}
      />
    </>
  )
}

/** Verbes appris un autre jour : on les récite de mémoire avant de les retrouver dans des phrases. */
export function VerbRecite({ pairs, onDone }: { pairs: VerbPair[]; onDone: (sc: FlashScore) => void }) {
  const names = pairs.map(pairLabel).join(' et ')
  return (
    <div className="verb-learn">
      <div className="learn-head">
        <span className="ex-label">Récite</span>
      </div>
      <Recite pairs={pairs} title="Tu t’en souviens ?" lead={`Appris avant : ${names}. De mémoire, forme par forme.`} onDone={onDone} />
    </div>
  )
}
