// Section « Verbes » : relier les formes (terminaisons, ponts, familles) et les travailler à l'oral.
import { useEffect, useMemo, useRef, useState } from 'react'
import { getCards, recordVerbCard } from '../data/repo'
import { Rating, type CardRecord, type Grade } from '../core/srs'
import { verbData, shortTense, type VerbEntry, type VerbPhrase } from '../core/verbs'
import {
  diagnose,
  dueVerbCards,
  gradeForSpeed,
  nextLevel,
  openLevels,
  openTenses,
  pickDrill,
  PERSONS_FR,
  twistOf,
  withReplies,
  SOLID_TO_UNLOCK,
  type DrillItem,
} from '../core/verbDrill'
import { mulberry32, shuffle } from '../core/rng'
import { stripAccents } from '../core/text'
import { useApp } from './context'
import { AudioButton, useSpeak } from './Audio'
import { VerbQuestion, type VerbAnswer } from './VerbQuestion'
import { recordVerbAnswer } from './slips'
import { Flash, type FlashScore } from './Flash'
import { flashQuestions, knownVerbs } from '../core/lessonVerbs'
import { isPaused, pause } from '../platform/pause'
import { canSpeak } from '../platform/tts'
import { ConjForm, Form, MiniRow, PersonLegend, VerbTable, verbOf } from './Verbs'
import { Drawn } from './Drawn'
import { useHideSardiFab } from './Tutor'

const TEST = typeof window !== 'undefined' && !!(window as unknown as { __FALA_TEST__?: boolean }).__FALA_TEST__
const DRILL_SIZE = 10
const MODE_KEY = 'fala.verbMode'

export type Mode = 'oral' | 'ecrit'

/** Verbes dont le mot a déjà été appris (la section Verbes ne fait que relier ce qu'on connaît). */
export function useKnownVerbs(cards: Map<string, CardRecord>): Set<string> {
  const { catalog } = useApp()
  return useMemo(() => new Set(knownVerbs(catalog.items, cards, verbData(), verbOf)), [catalog, cards])
}

export function VerbsScreen() {
  const [cards, setCards] = useState<Map<string, CardRecord>>(new Map())
  const [open, setOpen] = useState<string | null>(null)
  const [drill, setDrill] = useState<DrillItem[] | null>(null)
  const [intro, setIntro] = useState<number | null>(null)
  const [flash, setFlash] = useState(false)
  const [mode, setMode] = useState<Mode>(() => (localStorage.getItem(MODE_KEY) === 'ecrit' ? 'ecrit' : 'oral'))
  const data = verbData()
  const [q, setQ] = useState('')
  const [showOthers, setShowOthers] = useState(false)
  const known = useKnownVerbs(cards)

  const reload = () => void getCards().then(setCards)
  useEffect(reload, [])
  const switchMode = () => {
    const m: Mode = mode === 'oral' ? 'ecrit' : 'oral'
    localStorage.setItem(MODE_KEY, m)
    setMode(m)
  }

  // Les paliers ouverts sont mélangés : plus dur sur le moment, mieux retenu.
  const start = (infs: string[], ts: string[], c = cards) => {
    const rng = mulberry32(Date.now() & 0xffffffff)
    const items = withReplies(pickDrill(data, infs, ts, c, DRILL_SIZE, rng), rng)
    if (items.length) setDrill(items)
  }

  // En exercice, Sardi ne doit masquer aucun bouton (« Je ne peux pas écouter », réponses…).
  useHideSardiFab(flash || drill !== null || intro !== null)

  if (flash) return <FlashGame known={[...known]} onExit={() => setFlash(false)} />

  if (intro !== null)
    return (
      <LevelIntro
        level={intro}
        known={[...known]}
        cards={cards}
        mode={mode}
        onExit={() => {
          setIntro(null)
          reload()
        }}
      />
    )

  if (drill)
    return (
      <VerbDrill
        items={drill}
        mode={mode}
        tenses={openTenses(data, cards)}
        onExit={() => {
          setDrill(null)
          reload()
        }}
        onAgain={() => {
          setDrill(null)
          void getCards().then((c) => {
            setCards(c)
            start([...known], openTenses(data, c), c)
          })
        }}
      />
    )

  if (open && data.verbs[open])
    return <VerbDetail v={data.verbs[open]} known={known.has(open)} onBack={() => setOpen(null)} onPractice={() => start([open], openTenses(data, cards))} />

  const due = dueVerbCards(cards)
  const levels = data.levels ?? []
  const opened = openLevels(data, cards)
  const next = nextLevel(data, cards)
  const all = Object.values(data.verbs).sort((a, b) => a.inf.localeCompare(b.inf, 'pt'))
  const match = (v: VerbEntry) => !q || stripAccents(`${v.inf} ${v.fr}`.toLowerCase()).includes(stripAccents(q.toLowerCase()))
  const mine = all.filter((v) => known.has(v.inf) && match(v))
  const others = all.filter((v) => !known.has(v.inf) && match(v))

  return (
    <div className="page">
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <h1 style={{ margin: 0 }}>Verbes</h1>
        <button className="btn ghost small" onClick={switchMode} aria-label={mode === 'oral' ? 'Répondre en écrivant' : 'Répondre à voix haute'}>
          {mode === 'oral' ? <><Drawn name="speak" className="ic" />à voix haute</> : <><Drawn name="keyboard" className="ic" />à l’écrit</>}
        </button>
      </div>

      {known.size === 0 ? (
        <div className="notice info" style={{ marginTop: 12 }}>
          Apprends d’abord quelques verbes : ils apparaîtront ici.
        </div>
      ) : (
        <button className="btn block verbs-go" style={{ marginTop: 12 }} onClick={() => start([...known], openTenses(data, cards))}>
          S’entraîner{due ? ` · ${due} à revoir` : ''}
        </button>
      )}
      <button className="btn ghost block flash-go" style={{ marginTop: 8 }} onClick={() => setFlash(true)}>
        <Drawn name="bolt" className="ic" />Écoute éclair · 1 minute{flashBest() ? ` · record ${flashBest()}` : ''}
      </button>

      {levels.length > 0 && (
        <ol className="levels" aria-label="Paliers">
          {levels.map((l, i) => {
            const isOpen = opened.includes(i)
            const isNext = next?.index === i
            return (
              <li key={l.name} className={`level${isOpen ? ' open' : ''}${isNext ? ' next' : ''}`}>
                <span className="level-dot" aria-hidden="true">
                  {isOpen ? '✓' : i + 1}
                </span>
                <span className="level-text">
                  <b>{l.name}</b>
                  <span className="small muted" lang="pt-PT">
                    {l.ex}
                  </span>
                </span>
                {isNext && known.size > 0 && (
                  <button className={`btn small${next.ready ? '' : ' ghost'}`} onClick={() => setIntro(i)}>
                    {next.ready ? 'Découvrir' : `${Math.min(next.solid, SOLID_TO_UNLOCK)}/${SOLID_TO_UNLOCK}`}
                  </button>
                )}
              </li>
            )
          })}
        </ol>
      )}

      <h2>Tes verbes</h2>
      <input className="text-input" placeholder="Chercher un verbe" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Chercher un verbe" />
      {mine.length === 0 && <p className="small muted">Aucun pour l’instant.</p>}
      <VerbList verbs={mine} onOpen={setOpen} />
      {others.length > 0 && (
        <>
          <button className="btn ghost block" style={{ marginTop: 12 }} onClick={() => setShowOthers((x) => !x)} aria-expanded={showOthers}>
            À découvrir ({others.length})
          </button>
          {showOthers && <VerbList verbs={others} onOpen={setOpen} dim />}
        </>
      )}

      <details className="card verbs-system">
        <summary>Le système en 30 secondes</summary>
        <Endings />
        <Bridges />
      </details>
    </div>
  )
}

function VerbList({ verbs, onOpen, dim = false }: { verbs: VerbEntry[]; onOpen: (inf: string) => void; dim?: boolean }) {
  return (
    <div className="verb-list">
      {verbs.map((v) => (
        <button key={v.inf} className="verb-item" aria-disabled={dim || undefined} onClick={() => onOpen(v.inf)}>
          <span className="inf" lang="pt-PT">
            {v.inf}
          </span>
          <span className="fr">{v.fr}</span>
          {v.kind === 'irrégulier' && <span className="badge mastery-court">irrég.</span>}
        </button>
      ))}
    </div>
  )
}

/** Les marques de personne : identiques dans presque tous les temps. */
function Endings() {
  const v = verbData().verbs['falar'] ?? Object.values(verbData().verbs)[0]
  if (!v) return null
  const ts = ['Présent', 'Passé (pretérito perfeito)', 'Imparfait']
  const pron = verbData().sayPronouns ?? ['eu', 'tu', 'ele', 'nós', 'eles']
  return (
    <div>
      <h3>Une couleur par personne, la même partout</h3>
      <PersonLegend />
      <div className="tense-grid">
        {ts.map((t) => (
          <div key={t} className="tense">
            <div className="tense-name">{shortTense(t)}</div>
            {v.tenses[t].map((f, p) => (
              <div key={p} className="conj-row">
                <span className="pers">{pron[p]}</span> <ConjForm form={f} person={p} />
              </div>
            ))}
          </div>
        ))}
      </div>
      <p className="small muted" style={{ marginBottom: 0 }}>
        Seule exception : au passé, « tu » finit en -ste (falaste). Et au passé, « nós » des verbes en -ar prend un accent : falámos (passé) ≠ falamos (présent).
      </p>
    </div>
  )
}

/** Les trois ponts : un temps nouveau se déduit d'une forme déjà connue. */
function Bridges() {
  const { verbs } = verbData()
  const f = verbs['fazer']
  const l = verbs['falar']
  if (!f || !l) return null
  const T = (v: VerbEntry, t: string, p: number) => v.tenses[t]?.[p]
  const P = 'Passé (pretérito perfeito)'
  const rows = [
    {
      from: `eu ${T(f, 'Présent', 0)}`,
      to: `que eu ${T(f, 'Subjonctif présent', 0)}`,
      what: 'Présent « eu » → subjonctif présent',
      rule: `On enlève le -o et on change de voyelle : -e pour les verbes en -ar (${T(l, 'Présent', 0)} → ${T(l, 'Subjonctif présent', 0)}), -a pour -er/-ir. Il sert aussi à l’impératif de você, nós, vocês.`,
    },
    {
      from: `eles ${T(f, P, 4)}`,
      to: `se ${T(f, 'Subjonctif imparfait', 0)} · quando ${T(f, 'Subjonctif futur', 1)}`,
      what: 'Passé « eles » → subjonctifs imparfait et futur',
      rule: 'Sans -ram, on ajoute -sse (imparfait) ; sans -am, on garde -r (futur). Sans exception, même pour ser et ir (foram → fosse, for).',
    },
    {
      from: f.inf,
      to: `${T(f, 'Futur', 0)} · ${T(f, 'Conditionnel', 0)}`,
      what: 'Infinitif → futur et conditionnel',
      rule: 'L’infinitif entier + -ei / -ia. Seuls fazer, dizer, trazer raccourcissent : far-, dir-, trar-.',
    },
  ]
  return (
    <div>
      <h3>Trois ponts entre les temps</h3>
      <div className="bridges">
        {rows.map((r) => (
          <div key={r.what} className="bridge">
            <div className="small">
              <b>{r.what}</b>
            </div>
            <div className="from" lang="pt-PT">
              {r.from} → {r.to}
            </div>
            <div className="small muted">{r.rule}</div>
          </div>
        ))}
      </div>
    </div>
  )
}

function VerbDetail({ v, known, onBack, onPractice }: { v: VerbEntry; known: boolean; onBack: () => void; onPractice: () => void }) {
  const { families } = verbData()
  const bases = [
    ['présent', v.tenses['Présent']?.[0]],
    ['passé', v.tenses['Passé (pretérito perfeito)']?.[0]],
    ['futur', v.tenses['Futur']?.[0]],
    ['participe', v.participle],
  ].filter(([, f]) => f)
  return (
    <div className="page">
      <button className="btn ghost small" onClick={onBack}>
        ← Verbes
      </button>
      <h1 lang="pt-PT" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        {v.inf} <AudioButton text={v.inf} />
      </h1>
      <p className="muted" style={{ marginTop: -8 }}>
        {v.fr}
      </p>
      <div className="card">
        <div className="small muted">Ses formes clés (tout le reste en découle) :</div>
        <div className="row" style={{ gap: 14, flexWrap: 'wrap', marginTop: 4 }}>
          {bases.map(([k, f]) => (
            <span key={k}>
              <span className="small muted">{k} </span>
              <b lang="pt-PT">{k === 'participe' ? f : `${k === 'présent' || k === 'passé' || k === 'futur' ? 'eu ' : ''}${f}`}</b>
            </span>
          ))}
        </div>
        {v.family && families?.[v.family] && (
          <div className="notice info" style={{ marginTop: 10 }}>
            <b>Famille « {v.family} »</b> : {families[v.family]}
          </div>
        )}
      </div>
      {known ? (
        <button className="btn block" onClick={onPractice}>
          Travailler {v.inf}
        </button>
      ) : (
        <div className="notice info">Apprends d’abord ce verbe comme mot : il entrera ensuite dans l’entraînement.</div>
      )}
      <VerbTable hit={{ verb: v, form: v.inf, cells: [] }} />
    </div>
  )
}

// ---------- Entraînement ----------

function VerbDrill({ items: start, mode: chosen, tenses, onExit, onAgain }: { items: DrillItem[]; mode: Mode; tenses: string[]; onExit: () => void; onAgain: () => void }) {
  // « Je ne peux pas parler » : la suite de l'entraînement passe à l'écrit (comme pendant 15 min partout).
  const [mode, setMode] = useState<Mode>(chosen === 'oral' && isPaused('mic') ? 'ecrit' : chosen)
  const [items, setItems] = useState(start)
  const [i, setI] = useState(0)
  const [results, setResults] = useState<boolean[]>([])
  const item = items[i]
  const done = i >= items.length

  const { catalog } = useApp()
  const next = async (grade: Grade, ok: boolean, ms: number, a?: VerbAnswer) => {
    if (a) await recordVerbAnswer(item, a, catalog.items, mode)
    else await recordVerbCard(item.cardId, grade, ok, new Date(), { mode, tense: item.tense, ms })
    const tw = ok ? maybeTwist(item, tenses) : null
    if (tw) setItems((l) => [...l.slice(0, i + 1), tw, ...l.slice(i + 1)])
    setResults((r) => [...r, ok])
    setI((n) => n + 1)
  }

  if (done) {
    const ok = results.filter(Boolean).length
    return (
      <div className="page">
        <h1>Bien joué</h1>
        <div className="card" style={{ textAlign: 'center' }}>
          <div style={{ fontSize: 40, fontWeight: 800 }}>
            {ok} / {results.length}
          </div>
          <div className="muted">phrases réussies</div>
        </div>
        <button className="btn block" onClick={onAgain}>
          Encore
        </button>
        <button className="btn ghost block" style={{ marginTop: 8 }} onClick={onExit}>
          Retour aux verbes
        </button>
      </div>
    )
  }

  return (
    <div className="page">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <button className="btn ghost small" onClick={onExit}>
          <Drawn name="close" className="ic" />Arrêter
        </button>
        <span className="small muted">
          {i + 1} / {items.length}
        </span>
      </div>
      <div className="progress-dots" aria-hidden="true">
        {items.map((_, k) => (
          <span key={k} className={k < results.length ? (results[k] ? 'done' : 'miss') : ''} />
        ))}
      </div>
      {item.reply && mode === 'oral' && item.phrase?.q && item.phrase.a ? (
        <VerbQuestion key={i} item={item} onDone={(a) => void next(a.grade, a.ok, a.ms, a)} />
      ) : (
        <DrillCard
          key={`${i}-${mode}`}
          item={item}
          mode={mode}
          onDone={next}
          onNoVoice={() => {
            pause('mic')
            setMode('ecrit')
          }}
        />
      )}
    </div>
  )
}

export function DrillCard({ item, mode, onDone, onNoVoice }: { item: DrillItem; mode: Mode; onDone: (g: Grade, ok: boolean, ms: number) => void; onNoVoice?: () => void }) {
  const data = verbData()
  const v = data.verbs[item.inf]
  const say = useSpeak()
  const pron = data.sayPronouns?.[item.person] ?? ''
  const ph = item.phrase
  const [shown, setShown] = useState(false)
  const [value, setValue] = useState('')
  const [tries, setTries] = useState(0)
  const [hint, setHint] = useState<string | null>(null)
  const [verdict, setVerdict] = useState<null | { ok: boolean; grade: Grade }>(null)
  const [t0] = useState(() => Date.now())
  const [ms, setMs] = useState(0)
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => ref.current?.focus(), [])
  const reply = !!(item.reply && mode === 'oral' && ph?.q && ph.a)
  const spoken = reply ? ph!.a! : ph ? ph.pt : `${pron} ${item.answer}`
  useEffect(() => {
    if (reply) void say(ph!.q!).catch(() => undefined)
  }, [])

  const reveal = () => {
    if (!shown) setMs(Date.now() - t0)
    setShown(true)
    void say(spoken).catch(() => undefined)
  }
  const check = () => {
    const d = diagnose(value, item, v, data)
    const took = Date.now() - t0
    if (d.ok) {
      setVerdict({ ok: true, grade: gradeForSpeed(took, 'ecrit', tries === 0) })
      reveal()
    } else if (tries === 0) {
      setTries(1)
      setHint(d.hint)
    } else {
      setHint(d.hint)
      setVerdict({ ok: false, grade: Rating.Again })
      reveal()
    }
  }

  return (
    <>
      {item.twist && <div className="drill-twist">{item.twist}</div>}
      {reply ? (
        <div className="drill-prompt phrase reply">
          <div className="small muted">Réponds « oui »</div>
          <div className="row" style={{ justifyContent: 'center', gap: 10, alignItems: 'center' }}>
            <span className="who" lang="pt-PT">
              {ph!.q}
            </span>
            <AudioButton text={ph!.q!} />
          </div>
        </div>
      ) : ph ? (
        <div className="drill-prompt phrase">
          <div className="who">{ph.cue}</div>
          <div className="what">
            {ph.gloss}{' '}
            <span className="small muted" lang="pt-PT">
              · {v.label}
            </span>
          </div>
        </div>
      ) : (
        <div className="drill-prompt">
          <div className="who" lang="pt-PT">
            {pron}
            <span className="small muted" style={{ fontWeight: 500 }}>
              {' '}
              ({PERSONS_FR[item.person]})
            </span>
          </div>
          <div className="what">
            <b lang="pt-PT">{item.inf}</b> ({v.fr.toLowerCase()}) · <b>{shortTense(item.tense)}</b>
          </div>
        </div>
      )}

      {mode === 'ecrit' && !verdict && (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            check()
          }}
        >
          {ph && <Blank phrase={ph} />}
          <input
            ref={ref}
            className="text-input"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder="Le verbe conjugué"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            lang="pt-PT"
            aria-label="Le verbe conjugué"
            data-answer={TEST ? (ph?.ans ?? item.answer) : undefined}
          />
          {hint && (
            <div className="notice info drill-hint" role="status">
              {hint} <b>Réessaie.</b>
            </div>
          )}
          <button className="btn block" style={{ marginTop: 10 }} type="submit">
            Vérifier
          </button>
        </form>
      )}

      {mode === 'oral' && !shown && (
        <>
          <button className="btn block" style={{ marginTop: 12 }} onClick={reveal}>
            Voir la réponse
          </button>
          {onNoVoice && (
            <button className="btn ghost block" style={{ marginTop: 8 }} onClick={onNoVoice}>
              Je ne peux pas parler maintenant
            </button>
          )}
        </>
      )}

      {shown && (
        <div className="card" style={{ marginTop: 8 }}>
          {verdict && (
            <div className={`notice ${verdict.ok ? 'ok' : 'err'}`} style={{ marginBottom: 8 }}>
              {verdict.ok ? (tries ? 'Corrigé tout seul : bravo.' : 'Exact !') : hint}
            </div>
          )}
          <div className={`drill-answer row${ph ? " phrase" : ""}`} style={{ justifyContent: "center", gap: 10 }}>
            {reply ? (
              <span lang="pt-PT">{ph!.a}</span>
            ) : ph ? <PhraseAnswer phrase={ph} person={item.person} /> : (
              <span lang="pt-PT">
                {pron} <ConjForm form={item.answer} person={item.person} />
              </span>
            )}
            <AudioButton text={spoken} />
          </div>
          <div className="small muted" style={{ textAlign: 'center', marginTop: 6 }}>
            {item.inf} · {shortTense(item.tense)}
          </div>
          <MiniRow v={v} tense={item.tense} person={item.person} />
          <Why v={v} item={item} />
        </div>
      )}

      {shown && mode === 'oral' && (
        <div className="choices say-grade" style={{ marginTop: 12 }}>
          <button className="choice" data-correct={TEST ? 'true' : undefined} onClick={() => onDone(gradeForSpeed(ms, 'oral'), true, ms)}>
            <Drawn name="ok" className="ic" />Je savais
          </button>
          <button className="choice" onClick={() => onDone(Rating.Hard, true, ms)}>
            <Drawn name="almost" className="ic" />Presque
          </button>
          <button className="choice" onClick={() => onDone(Rating.Again, false, ms)}>
            <Drawn name="ko" className="ic" />Raté
          </button>
        </div>
      )}
      {verdict && mode === 'ecrit' && (
        <button className="btn block" style={{ marginTop: 12 }} onClick={() => onDone(verdict.grade, verdict.ok, ms)}>
          Continuer
        </button>
      )}
    </>
  )
}

/** La phrase pt-PT avec un trou à la place du verbe (mode écrit). */
function Blank({ phrase }: { phrase: VerbPhrase }) {
  const [a, b] = splitAt(phrase)
  return (
    <div className="drill-blank" lang="pt-PT">
      {a}
      <span className="blank">____</span>
      {b}
    </div>
  )
}

function PhraseAnswer({ phrase, person }: { phrase: VerbPhrase; person: number }) {
  const [a, b] = splitAt(phrase)
  const m = /^(.+?)(-(?:me|te|se|nos))?$/.exec(phrase.ans)!
  return (
    <span lang="pt-PT">
      {a}
      <Form form={m[1]} person={person} />
      {m[2] && <b>{m[2]}</b>}
      {b}
    </span>
  )
}

function splitAt(p: VerbPhrase): [string, string] {
  const i = p.pt.indexOf(` ${p.ans} `)
  if (i < 0) return [p.pt, '']
  return [p.pt.slice(0, i + 1), p.pt.slice(i + 1 + p.ans.length)]
}

/** Pourquoi cette forme : la règle (motif régulier), la famille ou l'irrégularité. */
function Why({ v, item }: { v: VerbEntry; item: DrillItem }) {
  const { families } = verbData()
  const st = verbData().structures?.[item.tense]
  if (st)
    return (
      <div className="small muted" style={{ marginTop: 8, textAlign: 'center' }}>
        Pour tous les verbes : {st.aux} au présent {st.link ? '+ a ' : ''}+ infinitif.
      </div>
    )
  if (item.kind === 'motif')
    return <div className="small muted" style={{ marginTop: 8, textAlign: 'center' }}>Même terminaison pour tous les verbes en {v.group} à ce temps.</div>
  return (
    <div className="small muted" style={{ marginTop: 8, textAlign: 'center' }}>
      Forme irrégulière à retenir telle quelle.
      {v.family && families?.[v.family] ? ` Famille « ${v.family} » : ${families[v.family]}` : ''}
    </div>
  )
}

/** Une fois sur trois après une bonne réponse : la même phrase avec une seule chose qui change. */
function maybeTwist(item: DrillItem, tenses: string[]): DrillItem | null {
  const rng = mulberry32(Date.now() & 0xffffffff)
  if (item.twist || rng() >= 1 / 3) return null
  return twistOf(item, verbData(), tenses, rng)
}

// ---------- Ouvrir un palier ----------

/** Ce que dit chaque temps, en mots simples (choix de l'écoute). */
const MEANING: Record<string, string> = {
  'Présent': 'en général',
  'Futur proche (ir + infinitif)': 'bientôt',
  'En cours (estar a + infinitif)': 'en ce moment même',
  'Passé (pretérito perfeito)': 'c’est fait, fini',
  'Imparfait': 'avant, ça durait',
  'Impératif': 'une demande à quelqu’un',
  'Subjonctif futur': 'si / quand… plus tard',
}
const LISTEN = 4
const INTRO_SAY = 6
/** Formes du nouveau palier dans sa découverte ; le reste vient des paliers déjà ouverts. */
const INTRO_NEW = 4

interface ListenQ {
  text: string
  tense: string
  options: string[]
}

/** Écoute : quelques formes sans repère, à classer par le sens ; puis le palier seul, à dire. */
function LevelIntro({ level, known, cards, mode, onExit }: { level: number; known: string[]; cards: Map<string, CardRecord>; mode: Mode; onExit: () => void }) {
  const data = verbData()
  const lvl = data.levels![level]
  const [step, setStep] = useState(0)
  const [picked, setPicked] = useState<string | null>(null)
  const [noAudio, setNoAudio] = useState(() => isPaused('audio') || !canSpeak())
  const say = useSpeak()
  const { listen, items } = useMemo(() => {
    const rng = mulberry32(Date.now() & 0xffffffff)
    const before = openTenses(data, cards)
    const pool = [...new Set([...lvl.tenses, ...before])].filter((t) => MEANING[t])
    const listen: ListenQ[] = []
    for (let k = 0; k < LISTEN && known.length; k++) {
      const tense = k % 2 === 0 ? lvl.tenses[(k / 2) % lvl.tenses.length] : pool[Math.floor(rng() * pool.length)]
      const vs = known.filter((inf) => data.verbs[inf]?.phrases?.[tense])
      if (!vs.length) continue
      const v = data.verbs[vs[Math.floor(rng() * vs.length)]]
      const p = Math.floor(rng() * 5)
      const row = v.phrases![tense]
      const p2 = row[p] ? p : row.findIndex(Boolean)
      const form = row[p2]!.ans
      const others = shuffle(pool.filter((t) => t !== tense), rng).slice(0, 2)
      const pron = tense === 'Impératif' ? '' : `${data.sayPronouns?.[p2] ?? ''} `
      listen.push({ text: `${pron}${form}`, tense, options: shuffle([tense, ...others], rng) })
    }
    // Le nouveau temps est tout de suite mélangé aux temps déjà vus (mieux retenu qu'un temps seul).
    const old = before.filter((t) => !lvl.tenses.includes(t))
    const fresh = pickDrill(data, known, lvl.tenses, cards, old.length ? INTRO_NEW : INTRO_SAY, rng)
    const mixed = old.length ? pickDrill(data, known, old, cards, INTRO_SAY - fresh.length, rng) : []
    return { listen, items: shuffle([...fresh, ...mixed], rng) }
  }, [level])
  const q = listen[step]
  useEffect(() => {
    if (q && !noAudio) void say(q.text).catch(() => undefined)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step])

  if (q)
    return (
      <div className="page">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <button className="btn ghost small" onClick={onExit}>
            <Drawn name="close" className="ic" />Arrêter
          </button>
          <b>{lvl.name}</b>
          <span className="small muted">
            {step + 1} / {listen.length}
          </span>
        </div>
        <div className="drill-prompt">
          <div className="who">C’est quand ?</div>
          {noAudio ? (
            <div className="vq-text" lang="pt-PT">
              {q.text}
            </div>
          ) : (
            <div className="row" style={{ justifyContent: 'center', marginTop: 8 }}>
              <AudioButton text={q.text} />
            </div>
          )}
        </div>
        <div className="choices">
          {q.options.map((t) => (
            <button
              key={t}
              className={`choice${picked ? (t === q.tense ? ' correct' : t === picked ? ' wrong' : '') : ''}`}
              data-correct={TEST && t === q.tense ? 'true' : undefined}
              disabled={!!picked}
              onClick={() => setPicked(t)}
            >
              {MEANING[t]}
            </button>
          ))}
        </div>
        {picked && (
          <>
            <div className="drill-answer phrase" lang="pt-PT" style={{ marginTop: 10 }}>
              {q.text}
            </div>
            <button
              className="btn block"
              style={{ marginTop: 12 }}
              onClick={() => {
                setPicked(null)
                setStep((n) => n + 1)
              }}
            >
              Continuer
            </button>
          </>
        )}
        {!picked && !noAudio && (
          <button
            className="btn ghost block"
            style={{ marginTop: 16 }}
            onClick={() => {
              pause('audio')
              setNoAudio(true)
            }}
          >
            Je ne peux pas écouter maintenant
          </button>
        )}
      </div>
    )
  return <VerbDrill items={items} mode={mode} tenses={lvl.tenses} onExit={onExit} onAgain={onExit} />
}

// ---------- Écoute éclair (1 minute) ----------

const FLASH_KEY = 'fala.flashBest'
const FLASH_SECONDS = 60

function flashBest(): number {
  return Number(localStorage.getItem(FLASH_KEY) ?? 0) || 0
}

/** Une minute pour classer le plus de phrases possible : avant, maintenant ou bientôt. */
function FlashGame({ known, onExit }: { known: string[]; onExit: () => void }) {
  const [round, setRound] = useState(0)
  const [score, setScore] = useState<FlashScore | null>(null)
  const [record, setRecord] = useState(false)
  const [best, setBest] = useState(flashBest)
  const queue = useMemo(() => {
    const qs = flashQuestions(verbData(), known, 80, mulberry32((Date.now() + round) & 0xffffffff))
    let k = 0
    return () => qs[k++] ?? null
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [round])
  const done = (s: FlashScore) => {
    setScore(s)
    setRecord(s.ok > best)
    if (s.ok > best) {
      localStorage.setItem(FLASH_KEY, String(s.ok))
      setBest(s.ok)
    }
  }
  return (
    <div className="page session-like">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <button className="btn ghost small" onClick={onExit}>
          <Drawn name="close" className="ic" />Arrêter
        </button>
        <span className="small muted">{best ? `Record : ${best}` : ''}</span>
      </div>
      {score ? (
        <>
          <h1>{record ? 'Nouveau record !' : 'Temps écoulé'}</h1>
          <div className="card" style={{ textAlign: 'center' }}>
            <div style={{ fontSize: 40, fontWeight: 800 }}>{score.ok}</div>
            <div className="muted">
              bonne{score.ok > 1 ? 's' : ''} réponse{score.ok > 1 ? 's' : ''} sur {score.total}
            </div>
          </div>
          <button
            className="btn block"
            onClick={() => {
              setScore(null)
              setRound((r) => r + 1)
            }}
          >
            Rejouer
          </button>
          <button className="btn ghost block" style={{ marginTop: 8 }} onClick={onExit}>
            Retour aux verbes
          </button>
        </>
      ) : (
        <Flash key={round} next={queue} seconds={FLASH_SECONDS} onDone={done} />
      )}
    </div>
  )
}
