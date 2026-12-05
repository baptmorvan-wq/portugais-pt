// Section « Verbes » : relier les formes (terminaisons, ponts, familles) et les travailler à l'oral.
import { useEffect, useMemo, useRef, useState } from 'react'
import { dayKey, getCards, recordVerbCard } from '../data/repo'
import { Rating, type CardRecord, type Grade } from '../core/srs'
import { verbData, shortTense, type VerbEntry, type VerbPhrase } from '../core/verbs'
import { diagnose, dueVerbCards, gradeForSpeed, pickDaily, pickDrill, PERSONS_FR, type DrillItem } from '../core/verbDrill'
import { mulberry32 } from '../core/rng'
import { stripAccents } from '../core/text'
import { useApp } from './context'
import { AudioButton, useSpeak } from './Audio'
import { ConjForm, PersonLegend, VerbTable, verbOf } from './Verbs'

const TEST = typeof window !== 'undefined' && !!(window as unknown as { __FALA_TEST__?: boolean }).__FALA_TEST__
const DRILL_SIZE = 10

export type Mode = 'oral' | 'ecrit'

/** Verbes dont le mot a déjà été appris (la section Verbes ne fait que relier ce qu'on connaît). */
export function useKnownVerbs(cards: Map<string, CardRecord>): Set<string> {
  const { catalog } = useApp()
  return useMemo(() => {
    const known = new Set<string>()
    const verbs = verbData().verbs
    for (const it of catalog.items) {
      if (it.kind !== 'verbe' && it.kind !== 'forme') continue
      const inf = verbOf(it)
      if (inf && verbs[inf] && cards.get(it.id)?.learnedAt) known.add(inf)
    }
    return known
  }, [catalog, cards])
}

export function VerbsScreen() {
  const [cards, setCards] = useState<Map<string, CardRecord>>(new Map())
  const [open, setOpen] = useState<string | null>(null)
  const [drill, setDrill] = useState<DrillItem[] | null>(null)
  const [mode, setMode] = useState<Mode>('oral')
  const data = verbData()
  const practice = data.practice ?? ['Présent']
  const [tenses, setTenses] = useState<string[]>([practice[0]])
  const [q, setQ] = useState('')
  const known = useKnownVerbs(cards)

  const reload = () => void getCards().then(setCards)
  useEffect(reload, [])

  const start = (infs: string[], ts: string[]) => {
    const items = pickDrill(data, infs, ts, cards, DRILL_SIZE, mulberry32(Date.now() & 0xffffffff))
    if (items.length) setDrill(items)
  }

  if (drill)
    return (
      <VerbDrill
        items={drill}
        mode={mode}
        onExit={() => {
          setDrill(null)
          reload()
        }}
        onAgain={() => {
          setDrill(null)
          void getCards().then((c) => {
            setCards(c)
            const items = pickDrill(data, [...known], tenses, c, DRILL_SIZE, mulberry32(Date.now() & 0xffffffff))
            if (items.length) setDrill(items)
          })
        }}
      />
    )

  if (open && data.verbs[open])
    return <VerbDetail v={data.verbs[open]} known={known.has(open)} onBack={() => setOpen(null)} onPractice={() => start([open], practice)} />

  const due = dueVerbCards(cards)
  const all = Object.values(data.verbs).sort((a, b) => a.inf.localeCompare(b.inf, 'pt'))
  const match = (v: VerbEntry) => !q || stripAccents(`${v.inf} ${v.fr}`.toLowerCase()).includes(stripAccents(q.toLowerCase()))
  const mine = all.filter((v) => known.has(v.inf) && match(v))
  const others = all.filter((v) => !known.has(v.inf) && match(v))
  const toggle = (t: string) => setTenses((cur) => (cur.includes(t) ? (cur.length > 1 ? cur.filter((x) => x !== t) : cur) : [...cur, t]))

  return (
    <div className="page">
      <h1>Verbes</h1>
      <p className="muted">Ne pas apprendre les formes une par une, mais les relier : les mêmes terminaisons partout, trois ponts entre les temps, des familles de verbes.</p>

      <div className="card">
        <h2 style={{ marginTop: 0 }}>Dis-le puis vérifie</h2>
        {known.size === 0 ? (
          <div className="notice info">Apprends d’abord quelques verbes (Accueil → Apprendre) : ils apparaîtront ici.</div>
        ) : (
          <>
            <div className="small muted">
              {known.size} verbe{known.size > 1 ? 's' : ''} connu{known.size > 1 ? 's' : ''}
              {due ? ` · ${due} forme${due > 1 ? 's' : ''} à revoir` : ''}
            </div>
            <div className="chips" style={{ marginTop: 8 }} role="group" aria-label="Temps à travailler">
              {practice.map((t) => (
                <button key={t} className="chip" aria-pressed={tenses.includes(t)} onClick={() => toggle(t)}>
                  {shortTense(t)}
                </button>
              ))}
            </div>
            <div className="chips" style={{ marginTop: 6 }} role="group" aria-label="Façon de répondre">
              <button className="chip" aria-pressed={mode === 'oral'} onClick={() => setMode('oral')}>
                🗣️ à voix haute
              </button>
              <button className="chip" aria-pressed={mode === 'ecrit'} onClick={() => setMode('ecrit')}>
                ⌨️ en l’écrivant
              </button>
            </div>
            <p className="small muted">
              {tenses.length > 1
                ? 'Les temps sont mélangés : c’est plus dur sur le moment, mais on retient nettement mieux.'
                : 'Nouveau temps ? Travaille-le seul une fois, puis mélange-le avec les autres dès la séance suivante.'}
            </p>
            <button className="btn block" onClick={() => start([...known], tenses)}>
              Commencer ({DRILL_SIZE} formes)
            </button>
          </>
        )}
      </div>

      <Endings />
      <Bridges />

      <h2>Tes verbes</h2>
      <input className="text-input" placeholder="Chercher un verbe" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Chercher un verbe" />
      {mine.length === 0 && <p className="small muted">Aucun pour l’instant.</p>}
      <VerbList verbs={mine} onOpen={setOpen} />
      {others.length > 0 && (
        <>
          <h2>À découvrir</h2>
          <p className="small muted">Tu peux déjà regarder leur conjugaison ; ils entreront dans l’entraînement une fois appris comme mots.</p>
          <VerbList verbs={others} onOpen={setOpen} dim />
        </>
      )}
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
    <div className="card">
      <h2 style={{ marginTop: 0 }}>Cinq terminaisons pour tous les temps</h2>
      <p className="small muted">Les personnes se reconnaissent à la fin du mot, quel que soit le temps. Une couleur par personne, la même partout dans l’app.</p>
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
    <div className="card">
      <h2 style={{ marginTop: 0 }}>Trois ponts entre les temps</h2>
      <p className="small muted">Pas besoin d’apprendre chaque temps de zéro : il se fabrique à partir d’une forme que tu connais déjà, même pour les irréguliers.</p>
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

function VerbDrill({ items, mode, onExit, onAgain }: { items: DrillItem[]; mode: Mode; onExit: () => void; onAgain: () => void }) {
  const [i, setI] = useState(0)
  const [results, setResults] = useState<boolean[]>([])
  const item = items[i]
  const done = i >= items.length

  const next = async (grade: Grade, ok: boolean, ms: number) => {
    await recordVerbCard(item.cardId, grade, ok, new Date(), { mode, tense: item.tense, ms })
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
          <div className="muted">formes retrouvées</div>
          <p className="small muted">Les formes ratées reviendront plus tôt ; les autres s’espacent.</p>
        </div>
        <button className="btn block" onClick={onAgain}>
          Encore {DRILL_SIZE} formes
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
          ✕ Arrêter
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
      <DrillCard key={i} item={item} mode={mode} onDone={next} />
    </div>
  )
}

export function DrillCard({ item, mode, onDone }: { item: DrillItem; mode: Mode; onDone: (g: Grade, ok: boolean, ms: number) => void }) {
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
  const spoken = ph ? ph.pt : `${pron} ${item.answer}`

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
      {ph ? (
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
        <button className="btn block" style={{ marginTop: 12 }} onClick={reveal}>
          Voir la réponse
        </button>
      )}

      {shown && (
        <div className="card" style={{ marginTop: 8 }}>
          {verdict && (
            <div className={`notice ${verdict.ok ? 'ok' : 'err'}`} style={{ marginBottom: 8 }}>
              {verdict.ok ? (tries ? 'Corrigé tout seul : bravo.' : 'Exact !') : hint}
            </div>
          )}
          <div className={`drill-answer row${ph ? " phrase" : ""}`} style={{ justifyContent: "center", gap: 10 }}>
            {ph ? <PhraseAnswer phrase={ph} person={item.person} /> : (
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
            ✅ Je savais
          </button>
          <button className="choice" onClick={() => onDone(Rating.Hard, true, ms)}>
            🤏 Presque
          </button>
          <button className="choice" onClick={() => onDone(Rating.Again, false, ms)}>
            ❌ Raté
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
      <ConjForm form={m[1]} person={person} />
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

/** Toute la ligne du temps, la case demandée en évidence : la forme reste reliée aux autres. */
function MiniRow({ v, tense, person }: { v: VerbEntry; tense: string; person: number }) {
  const pron = verbData().sayPronouns ?? []
  return (
    <div className="mini-row" aria-label={`${shortTense(tense)} de ${v.inf}`}>
      {v.tenses[tense].map((f, p) =>
        f ? (
          <span key={p} className={`cell${p === person ? ' target' : ''}`} lang="pt-PT">
            <span className="muted">{pron[p]}</span> <ConjForm form={f} person={p} />
          </span>
        ) : null,
      )}
    </div>
  )
}

/** Pourquoi cette forme : la règle (motif régulier), la famille ou l'irrégularité. */
function Why({ v, item }: { v: VerbEntry; item: DrillItem }) {
  const { families } = verbData()
  if (item.kind === 'motif')
    return <div className="small muted" style={{ marginTop: 8, textAlign: 'center' }}>Même terminaison pour tous les verbes en {v.group} à ce temps.</div>
  return (
    <div className="small muted" style={{ marginTop: 8, textAlign: 'center' }}>
      Forme irrégulière à retenir telle quelle.
      {v.family && families?.[v.family] ? ` Famille « ${v.family} » : ${families[v.family]}` : ''}
    </div>
  )
}

// ---------- Verbes dans la séance du jour ----------

export const DAILY_VERBS = 5
const DAY_KEY = 'fala.verbsDay'
const MODE_KEY = 'fala.verbMode'

/** Les phrases de verbes du jour ont-elles déjà été faites aujourd'hui ? */
export function dailyVerbsDone(now = new Date()): boolean {
  try {
    return localStorage.getItem(DAY_KEY) === dayKey(now)
  } catch {
    return false
  }
}

/** Fin de séance : quelques phrases de verbes (à revoir d'abord), sans passer par l'onglet. */
export function DailyVerbs({ onDone }: { onDone: () => void }) {
  const [cards, setCards] = useState<Map<string, CardRecord> | null>(null)
  const known = useKnownVerbs(cards ?? new Map())
  const [items, setItems] = useState<DrillItem[] | null>(null)
  const [i, setI] = useState(0)
  const [results, setResults] = useState<boolean[]>([])
  const [mode, setMode] = useState<Mode>(() => (localStorage.getItem(MODE_KEY) === 'ecrit' ? 'ecrit' : 'oral'))

  useEffect(() => void getCards().then(setCards), [])
  useEffect(() => {
    if (!cards || items) return
    const picked = pickDaily(verbData(), [...known], cards, DAILY_VERBS, mulberry32(Date.now() & 0xffffffff))
    if (!picked.length) onDone()
    else setItems(picked)
  }, [cards, known, items, onDone])

  if (!items) return null
  const finish = () => {
    try {
      localStorage.setItem(DAY_KEY, dayKey(new Date()))
    } catch {
      /* stockage indisponible : on reproposera demain */
    }
    onDone()
  }
  const item = items[Math.min(i, items.length - 1)]
  const next = async (grade: Grade, ok: boolean, ms: number) => {
    await recordVerbCard(item.cardId, grade, ok, new Date(), { mode, tense: item.tense, ms })
    if (i + 1 >= items.length) return finish()
    setResults((r) => [...r, ok])
    setI((n) => n + 1)
  }
  const switchMode = () => {
    const m: Mode = mode === 'oral' ? 'ecrit' : 'oral'
    localStorage.setItem(MODE_KEY, m)
    setMode(m)
  }
  return (
    <div className="page daily-verbs">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <button className="btn ghost small" onClick={finish}>
          Passer
        </button>
        <b>Verbes du jour</b>
        <button className="btn ghost small" onClick={switchMode} aria-label={mode === 'oral' ? 'Répondre en écrivant' : 'Répondre à voix haute'}>
          {mode === 'oral' ? '⌨️' : '🗣️'}
        </button>
      </div>
      <div className="progress-dots" aria-hidden="true">
        {items.map((_, k) => (
          <span key={k} className={k < results.length ? (results[k] ? 'done' : 'miss') : ''} />
        ))}
      </div>
      <DrillCard key={`${i}-${mode}`} item={item} mode={mode} onDone={next} />
    </div>
  )
}
