// Section « Verbes » : relier les formes (terminaisons, ponts, familles) et les travailler à l'oral.
import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { dayKey, getCards, recordVerbCard, verbSpeed } from '../data/repo'
import { Rating, type CardRecord, type Grade } from '../core/srs'
import { isIrregularCell, verbData, shortTense, type VerbEntry, type VerbPhrase } from '../core/verbs'
import {
  diagnose,
  dueVerbCards,
  gradeForSpeed,
  openTenses,
  pickDrill,
  PERSONS_FR,
  twistOf,
  withReplies,
  cardIdFor,
  isFast,
  retestOf,
  RETEST_GAP,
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
import { ConjForm, Form, MiniRow, PersonLegend, VerbTable, verbOf } from './Verbs'
import { Drawn } from './Drawn'
import { Sardi } from './Sardi'
import { useHideSardiFab } from './Tutor'
import { makeFiche, useFicheCount } from './Fiches'
import { FICHE_TENSES, listFiche, unitFiche, verbFiche } from '../core/fiche'
import { discoverTarget, markUnitSeen, seenUnits, readyTraps, groupFast, unitOfCard, allUnits, cardAllowed, cellCardIds, groupState, gridGroups, nextUnit, openUnits, unitCardIds, unitVerbs, type CellState, type VerbUnit } from '../core/units'

const TEST = typeof window !== 'undefined' && !!(window as unknown as { __FALA_TEST__?: boolean }).__FALA_TEST__
/** Une manche : une minute environ (on finit la question en cours), au plus DRILL_SIZE formes. */
const DRILL_SIZE = 8
const ROUND_MS = 60_000
const ROUND_MIN = 4
const MODE_KEY = 'fala.verbMode'

export type Mode = 'oral' | 'ecrit'

/** Verbes dont le mot a déjà été appris (la section Verbes ne fait que relier ce qu'on connaît). */
export function useKnownVerbs(cards: Map<string, CardRecord>): Set<string> {
  const { catalog } = useApp()
  return useMemo(() => new Set(knownVerbs(catalog.items, cards, verbData(), verbOf)), [catalog, cards])
}

export function VerbsScreen({ onFiches }: { onFiches?: () => void } = {}) {
  const [cards, setCards] = useState<Map<string, CardRecord>>(new Map())
  const [open, setOpen] = useState<string | null>(null)
  const [drill, setDrill] = useState<DrillItem[] | null>(null)
  const [intro, setIntro] = useState<string | null>(null)
  const [flash, setFlash] = useState(false)
  const [mode, setMode] = useState<Mode>(() => (localStorage.getItem(MODE_KEY) === 'ecrit' ? 'ecrit' : 'oral'))
  const data = verbData()
  const [q, setQ] = useState('')
  const [showOthers, setShowOthers] = useState(false)
  const known = useKnownVerbs(cards)
  const ficheCount = useFicheCount()

  const [speed, setSpeed] = useState<{ now: number | null; before: number | null }>()
  const [traps, setTraps] = useState(false)
  const reload = () => {
    void getCards().then(setCards)
    void verbSpeed().then(setSpeed)
  }
  useEffect(reload, [])
  const switchMode = () => {
    const m: Mode = mode === 'oral' ? 'ecrit' : 'oral'
    localStorage.setItem(MODE_KEY, m)
    setMode(m)
  }

  // Les unités ouvertes sont mélangées : plus dur sur le moment, mieux retenu.
  const start = (infs: string[] | null, c = cards) => {
    const rng = mulberry32(Date.now() & 0xffffffff)
    const opened = openUnits(data, c)
    const pool = infs ?? [...new Set([...known, ...unitVerbs(data, opened)])]
    const items = withReplies(pickDrill(data, pool, openTenses(data, c), c, DRILL_SIZE, rng, new Date(), (id) => cardAllowed(id, data, opened)), rng)
    if (items.length) setDrill(items)
  }

  // En exercice, Sardi ne doit masquer aucun bouton (« Je ne peux pas écouter », réponses…).
  useHideSardiFab(flash || traps || drill !== null || intro !== null)

  if (flash) return <FlashGame known={[...known]} onExit={() => setFlash(false)} />
  if (traps)
    return (
      <TrapRound
        cards={cards}
        onExit={() => {
          setTraps(false)
          reload()
        }}
      />
    )

  const unit = intro ? allUnits(data).find((u) => u.id === intro) : undefined
  if (unit)
    return (
      <UnitIntro
        unit={unit}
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
        timed
        allow={(id) => cardAllowed(id, data, openUnits(data, cards))}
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
            start(null, c)
          })
        }}
      />
    )

  if (open && data.verbs[open])
    return <VerbDetail v={data.verbs[open]} known={known.has(open)} onBack={() => setOpen(null)} onPractice={() => start([open])} />

  const due = dueVerbCards(cards)
  const opened = openUnits(data, cards)
  const next = nextUnit(data, cards)
  const canTrain = known.size > 0 || unitVerbs(data, opened).length > 0
  /** Fiche d'une liste de verbes à un temps : ceux qu'on connaît (et ceux des règles ouvertes), sinon les irréguliers de la carte. */
  const listFor = (t: string) => {
    let infs = [...new Set([...known, ...unitVerbs(data, opened)])]
    if (infs.length < 4) infs = [...new Set([...infs, ...gridGroups(data).flatMap((g) => g.verbs)])]
    const f = listFiche(t, infs, data)
    if (f) void makeFiche(f)
  }
  const all = Object.values(data.verbs).sort((a, b) => a.inf.localeCompare(b.inf, 'pt'))
  const match = (v: VerbEntry) => !q || stripAccents(`${v.inf} ${v.fr}`.toLowerCase()).includes(stripAccents(q.toLowerCase()))
  const mine = all.filter((v) => known.has(v.inf) && match(v))
  const others = all.filter((v) => !known.has(v.inf) && match(v))

  return (
    <div className="page">
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <h1 style={{ margin: 0 }}>Conjugaison</h1>
        <button className="btn ghost small" data-tuto="conj-mode" onClick={switchMode} aria-label={mode === 'oral' ? 'Répondre en écrivant' : 'Répondre à voix haute'}>
          {mode === 'oral' ? <><Drawn name="speak" className="ic" />à voix haute</> : <><Drawn name="keyboard" className="ic" />à l’écrit</>}
        </button>
      </div>

      {next && (
        <div className={`card unit-next${next.ready ? ' ready' : ''}`}>
          <div className="unit-next-text">
            <span className="small muted">{shortTense(next.unit.tense)}</span>
            <b>{next.unit.name}</b>
            <span className="small" lang="pt-PT">
              {next.unit.ex}
            </span>
          </div>
          <button className={`btn small${next.ready ? '' : ' ghost'}`} onClick={() => setIntro(next.unit.id)}>
            Découvrir
          </button>
        </div>
      )}

      {canTrain ? (
        <button className="btn block verbs-go" style={{ marginTop: 12 }} onClick={() => start(null)}>
          S’entraîner{due ? ` · ${due} à revoir` : ''}
        </button>
      ) : (
        <div className="notice info" style={{ marginTop: 12 }}>
          Apprends d’abord quelques verbes : ils apparaîtront ici.
        </div>
      )}
      <button className="btn ghost block flash-go" style={{ marginTop: 8 }} onClick={() => setFlash(true)}>
        <Drawn name="bolt" className="ic" />Écoute éclair · 1 minute{flashBest() ? ` · record ${flashBest()}` : ''}
      </button>
      {readyTraps(data, cards).length > 0 && (
        <button className="btn ghost block traps-go" style={{ marginTop: 8 }} onClick={() => setTraps(true)}>
          Paires pièges · <span lang="pt-PT">pus / pude</span>
        </button>
      )}

      <ConjGrid cards={cards} onOpen={setOpen} onUnit={setIntro} speed={speed} />

      <section className="card fiche-make" aria-label="Fiches à réciter">
        <h2 style={{ margin: 0 }}>Fiches à réciter</h2>
        <div className="fiche-tools">
          {FICHE_TENSES.map((t) => (
            <button key={t} className="btn ghost small" onClick={() => listFor(t)}>
              <Drawn name="fiche" className="ic" />
              {shortTense(t)}
            </button>
          ))}
          {ficheCount > 0 && onFiches && (
            <button className="btn ghost small" onClick={onFiches}>
              Mes fiches · {ficheCount}
            </button>
          )}
        </div>
      </section>

      <details className="card verbs-all">
        <summary>Tous les verbes</summary>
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
      </details>

      <details className="card verbs-system">
        <summary>Le système en 30 secondes</summary>
        <Endings />
        <Bridges />
      </details>
    </div>
  )
}

const GRID_TENSES = ['Présent', 'Passé (pretérito perfeito)', 'Imparfait']
const STATE_LABEL: Record<CellState, string> = { vide: 'pas encore ouvert', ouvert: 'ouvert', acquis: 'acquis', solide: 'solide' }
const REG_ROWS: [string, string][] = [
  ['-ar', 'falar'],
  ['-er', 'comer'],
  ['-ir', 'abrir'],
]

/** La carte de la branche : les verbes × les temps, rangés par familles ; chaque case montre où on en est. */
const fmtS = (ms: number) => `${(ms / 1000).toFixed(1).replace('.', ',')} s`

function ConjGrid({ cards, onOpen, onUnit, speed }: { cards: Map<string, CardRecord>; onOpen: (inf: string) => void; onUnit: (id: string) => void; speed?: { now: number | null; before: number | null } }) {
  const data = verbData()
  const groups = gridGroups(data)
  const fp = allUnits(data).filter((u) => data.structures?.[u.tense] && !u.later)
  const cell = (v: VerbEntry, t: string) => {
    const ids = cellCardIds(v, t, data)
    const st = groupState(ids, cards)
    const fast = st !== 'vide' && groupFast(ids, cards)
    const f = v.tenses[t]?.[0]
    return (
      <td key={t} className={`cg-cell s-${st}${fast ? ' fast' : ''}`} aria-label={`${f} : ${STATE_LABEL[st]}${fast ? ', rapide' : ''}`}>
        <span lang="pt-PT">{f}</span>
      </td>
    )
  }
  const row = (v: VerbEntry, label?: string) => (
    <tr key={label ?? v.inf} className="cg-row" onClick={() => onOpen(v.inf)}>
      <th scope="row" lang="pt-PT">
        {label ?? v.inf}
      </th>
      {GRID_TENSES.map((t) => cell(v, t))}
    </tr>
  )
  return (
    <section className="conj-map" aria-label="Carte de la conjugaison">
      <h2>Ta carte</h2>
      <div className="cg-legend small muted" aria-hidden="true">
        {(['ouvert', 'acquis', 'solide'] as CellState[]).map((s) => (
          <span key={s}>
            <i className={`cg-dot s-${s}`} />
            {STATE_LABEL[s]}
          </span>
        ))}
        <span>
          <i className="cg-dot fast-dot" />
          rapide
        </span>
      </div>
      {speed?.now && (
        <div className="cg-speed small">
          <Drawn name="bolt" className="ic" />
          {fmtS(speed.now)} par réponse{speed.before ? ` · ${fmtS(speed.before)} il y a deux semaines` : ''}
        </div>
      )}
      <div className="cg-chips">
        {fp.map((u) => {
          const st = groupState(unitCardIds(u, data), cards)
          return (
            <button key={u.id} className={`cg-chip s-${st}`} onClick={() => onUnit(u.id)} aria-label={`${u.name} : ${STATE_LABEL[st]}`}>
              <b>{u.name}</b> <span lang="pt-PT">{u.ex.split(',')[0]}</span>
            </button>
          )
        })}
      </div>
      <table className="conj-grid">
        <thead>
          <tr>
            <th />
            {GRID_TENSES.map((t) => (
              <th key={t} scope="col">
                {shortTense(t)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr className="cg-fam">
            <td colSpan={4}>Les réguliers</td>
          </tr>
          {REG_ROWS.map(([g, inf]) => data.verbs[inf] && row(data.verbs[inf], g))}
          {groups.map((g) => (
            <Fragment key={g.name}>
              <tr className="cg-fam">
                <td colSpan={4}>{g.name}</td>
              </tr>
              {g.verbs.map((inf) => row(data.verbs[inf]))}
            </Fragment>
          ))}
        </tbody>
      </table>
    </section>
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
  const rules = allUnits(verbData()).filter((u) => u.verbs.includes(v.inf) && !u.later)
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
        {rules.map((u) => (
          <div key={u.id} className="notice info unit-rule" style={{ marginTop: 10 }}>
            <b>
              {shortTense(u.tense)} · {u.name}
            </b>{' '}
            : {u.rule}
          </div>
        ))}
        {!rules.length && v.family && families?.[v.family] && (
          <div className="notice info" style={{ marginTop: 10 }}>
            <b>Famille « {v.family} »</b> : {families[v.family]}
          </div>
        )}
      </div>
      <button className="btn ghost block" style={{ marginBottom: 8 }} onClick={() => void makeFiche(verbFiche(v, verbData()))}>
        <Drawn name="fiche" className="ic" />
        Faire une fiche
      </button>
      {known ? (
        <button className="btn block" onClick={onPractice}>
          Travailler {v.inf}
        </button>
      ) : (
        <div className="notice info">Apprends d’abord ce verbe comme mot.</div>
      )}
      <VerbTable hit={{ verb: v, form: v.inf, cells: [] }} />
    </div>
  )
}

// ---------- Entraînement ----------

function VerbDrill({
  items: start,
  mode: chosen,
  tenses,
  onExit,
  onAgain,
  timed = false,
  allow = () => true,
  onFinish,
}: {
  items: DrillItem[]
  mode: Mode
  tenses: string[]
  onExit: () => void
  onAgain: () => void
  /** Manche d'une minute, puis « Encore une ? » (l'entraînement) ; sinon toute la liste (découverte). */
  timed?: boolean
  /** Cartes permises (unités ouvertes) : « change une chose » ne doit pas ouvrir une autre famille. */
  allow?: (cardId: string) => boolean
  /** Manche de fin de leçon : pas d'écran de fin, on passe directement à la suite. */
  onFinish?: () => void
}) {
  // « Je ne peux pas parler » : la suite de l'entraînement passe à l'écrit (comme pendant 15 min partout).
  const [mode, setMode] = useState<Mode>(chosen === 'oral' && isPaused('mic') ? 'ecrit' : chosen)
  const [items, setItems] = useState(start)
  const [i, setI] = useState(0)
  const [results, setResults] = useState<boolean[]>([])
  const [t0] = useState(() => Date.now())
  const [stopped, setStopped] = useState(false)
  const item = items[i]
  const done = stopped || i >= items.length

  const { catalog } = useApp()
  useEffect(() => {
    if (done && onFinish) onFinish()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [done])
  const next = async (grade: Grade, ok: boolean, ms: number, a?: VerbAnswer) => {
    if (a) await recordVerbAnswer(item, a, catalog.items, mode)
    else await recordVerbCard(item.cardId, grade, ok, new Date(), { mode, tense: item.tense, ms, fast: isFast(mode, ms) })
    const rng = mulberry32(Date.now() & 0xffffffff)
    // Ratée : elle revient un peu plus loin, dans une autre phrase. Réussie : parfois « change une chose ».
    const cand = ok ? maybeTwist(item, tenses) : retestOf(item, verbData(), rng)
    const extra = cand && allow(cand.cardId) ? cand : null
    let list = items
    if (extra) {
      const at = ok ? i + 1 : Math.min(i + 1 + RETEST_GAP, items.length)
      list = [...items.slice(0, at), extra, ...items.slice(at)]
      setItems(list)
    }
    setResults((r) => [...r, ok])
    // Fin de manche après une minute, sauf si une forme ratée attend encore sa reprise.
    const pendingRetest = list.slice(i + 1).some((x) => x.again)
    if (timed && Date.now() - t0 >= ROUND_MS && results.length + 1 >= ROUND_MIN && !pendingRetest) setStopped(true)
    setI((n) => n + 1)
  }

  if (done && onFinish) return null
  if (done) {
    const ok = results.filter(Boolean).length
    return (
      <div className="page">
        <h1>{timed ? 'Manche finie' : 'Bien joué'}</h1>
        <div className="card" style={{ textAlign: 'center' }}>
          <div style={{ fontSize: 40, fontWeight: 800 }}>
            {ok} / {results.length}
          </div>
          <div className="muted">phrases réussies</div>
        </div>
        {timed ? (
          <>
            <button className="btn block round-again" onClick={onAgain}>
              Encore une
            </button>
            <button className="btn ghost block" style={{ marginTop: 8 }} onClick={onExit}>
              Retour aux verbes
            </button>
          </>
        ) : (
          <>
            <button className="btn block" onClick={onAgain}>
              Encore
            </button>
            <button className="btn ghost block" style={{ marginTop: 8 }} onClick={onExit}>
              Retour aux verbes
            </button>
          </>
        )}
      </div>
    )
  }

  return (
    <div className="page">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        {onFinish ? (
          <div className="ex-label">Manche de conjugaison</div>
        ) : (
          <button className="btn ghost small" onClick={onExit}>
            <Drawn name="close" className="ic" />Arrêter
          </button>
        )}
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
    } else if (tries === 0 && item.seen) {
      // Forme déjà réussie une fois : un indice, et on la retrouve soi-même.
      setTries(1)
      setHint(d.hint)
    } else if (tries === 0) {
      // Jamais réussie : un indice ne la ferait pas venir. On montre le modèle et sa règle.
      setHint(null)
      setVerdict({ ok: false, grade: Rating.Again })
      reveal()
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
            data-seen={TEST ? String(!!item.seen) : undefined}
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
              {verdict.ok ? (tries ? 'Corrigé tout seul : bravo.' : 'Exact !') : (hint ?? 'Voici la forme.')}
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
  const unit = unitOfCard(item.cardId, verbData())
  if (unit && !unit.reg)
    return (
      <div className="small muted why-rule" style={{ marginTop: 8, textAlign: 'center' }}>
        <b>{unit.name}</b> : {unit.rule}
      </div>
    )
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

// ---------- Découvrir une unité ----------

const BUILD_MAX = 6
/** En fin de leçon, la découverte reste courte. */
const LESSON_BUILD_MAX = 4
const PS_TENSE = 'Passé (pretérito perfeito)'

/** Les formes à construire soi-même : celles de l'unité, plus « tu / nós » tirés de « eles » au passé. */
function buildItems(unit: VerbUnit, known: string[], cards: Map<string, CardRecord>, rng: () => number, max = BUILD_MAX): DrillItem[] {
  const data = verbData()
  if (data.structures?.[unit.tense]) return pickDrill(data, known.length ? known : Object.keys(data.verbs), [unit.tense], cards, Math.min(5, max), rng)
  const pron = data.sayPronouns ?? []
  return unit.build.slice(0, max).flatMap(([inf, person]) => {
    const v = data.verbs[inf]
    const answer = v?.tenses[unit.tense]?.[person]
    if (!answer) return []
    const { id, kind } = cardIdFor(v, unit.tense, person, data)
    let twist: string | undefined
    if (unit.tense === PS_TENSE && (person === 1 || person === 3)) twist = `eles ${v.tenses[PS_TENSE][4]} → ${pron[person]} ?`
    else if (unit.reg && !v.irr?.length && !known.includes(inf)) twist = 'Un verbe que tu n’as jamais conjugué'
    return [{ inf, tense: unit.tense, person, answer, cardId: id, kind, ...(twist ? { twist } : {}) }]
  })
}

function PairSide({ side, tense }: { side: [string, number] | string; tense: string }) {
  const data = verbData()
  if (typeof side === 'string')
    return (
      <span className="unit-pair-side">
        <b lang="pt-PT">{side}</b>
        <AudioButton text={side} />
      </span>
    )
  const [inf, p] = side
  const f = data.verbs[inf].tenses[tense][p]
  const text = `${data.sayPronouns?.[p] ?? ''} ${f}`
  return (
    <span className="unit-pair-side">
      <span lang="pt-PT">
        <span className="pers">{data.sayPronouns?.[p]}</span> <ConjForm form={f} person={p} />
      </span>
      <AudioButton text={text} />
    </span>
  )
}

/**
 * Découverte d'une unité (1 à 3 min) : écouter des paires en contraste, trouver ce qui change,
 * lire la règle en une ligne, puis construire soi-même les formes (règle trouvée > règle donnée).
 */
function UnitIntro({ unit, known, cards, mode, onExit, lesson = false }: { unit: VerbUnit; known: string[]; cards: Map<string, CardRecord>; mode: Mode; onExit: () => void; lesson?: boolean }) {
  const data = verbData()
  const [step, setStep] = useState<'listen' | 'ask' | 'rule' | 'build'>('listen')
  // La règle est vue : elle ne sera plus proposée en fin de leçon.
  useEffect(() => {
    if (step === 'rule') markUnitSeen(unit.id)
  }, [step, unit.id])
  const [picked, setPicked] = useState<string | null>(null)
  const options = useMemo(() => (unit.ask ? shuffle([...unit.ask], mulberry32(Date.now() & 0xffffffff)) : []), [unit.id])
  const items = useMemo(() => buildItems(unit, known, cards, mulberry32(Date.now() & 0xffffffff), lesson ? LESSON_BUILD_MAX : BUILD_MAX), [unit.id])
  const sample = (unit.verbs.length ? unit.verbs : ['falar', 'comer', 'abrir']).filter((inf) => data.verbs[inf]?.tenses[unit.tense]).slice(0, 3)
  const pron = data.sayPronouns ?? []

  if (step === 'build')
    return items.length ? (
      <VerbDrill items={items} mode={mode} tenses={[unit.tense]} onExit={onExit} onAgain={onExit} onFinish={lesson ? onExit : undefined} allow={(id) => cardAllowed(id, data, new Set([...openUnits(data, cards), unit.id]))} />
    ) : (
      <div className="page">
        <div className="notice info">Apprends d’abord quelques verbes pour t’entraîner ici.</div>
        <button className="btn block" onClick={onExit}>
          Retour
        </button>
      </div>
    )

  const head = (
    <div className="row" style={{ justifyContent: 'space-between' }}>
      <button className="btn ghost small" onClick={onExit}>
        <Drawn name="close" className="ic" />Arrêter
      </button>
      <span className="small muted">
        {shortTense(unit.tense)} · {unit.name}
      </span>
    </div>
  )

  if (step === 'listen' || step === 'ask')
    return (
      <div className="page unit-intro">
        {head}
        {lesson && (
          <div className="unit-lesson-kicker">
            <Sardi size={44} bubbles={false} />
            <span>Une nouvelle règle à découvrir</span>
          </div>
        )}
        <h1>Écoute</h1>
        <div className="unit-pairs">
          {unit.pairs.map((pair, k) => (
            <div key={k} className="unit-pair card">
              <PairSide side={pair[0]} tense={unit.tense} />
              <span className="unit-vs" aria-hidden="true">
                ·
              </span>
              <PairSide side={pair[1]} tense={unit.tense} />
            </div>
          ))}
        </div>
        {step === 'listen' ? (
          <button className="btn block" style={{ marginTop: 12 }} onClick={() => setStep(unit.ask ? 'ask' : 'rule')}>
            Continuer
          </button>
        ) : (
          <>
            <h2>Qu’est-ce qui change ?</h2>
            <div className="choices">
              {options.map((o) => (
                <button
                  key={o}
                  className={`choice${picked ? (o === unit.ask![0] ? ' right' : o === picked ? ' wrong' : '') : ''}`}
                  data-correct={TEST && o === unit.ask![0] ? 'true' : undefined}
                  disabled={!!picked}
                  onClick={() => setPicked(o)}
                >
                  {o}
                </button>
              ))}
            </div>
            {picked && (
              <button className="btn block" style={{ marginTop: 12 }} onClick={() => setStep('rule')}>
                Continuer
              </button>
            )}
          </>
        )}
      </div>
    )

  return (
    <div className="page unit-intro">
      {head}
      <h1>La règle</h1>
      <div className="card unit-rule-card">
        <p className="unit-rule-text">{unit.rule}</p>
        {unit.fr && <p className="small muted unit-fr">{unit.fr}</p>}
        {!data.structures?.[unit.tense] && (
          <div className="tense-grid">
            {sample.map((inf) => (
              <div key={inf} className="tense">
                <div className="tense-name" lang="pt-PT">
                  {inf}
                </div>
                {data.verbs[inf].tenses[unit.tense].map((f, p) => (
                  <div key={p} className={`conj-row${isIrregularCell(data.verbs[inf], unit.tense, p) ? ' irr' : ''}`}>
                    <span className="pers">{pron[p]}</span> <ConjForm form={f} person={p} />
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}
      </div>
      <button className="btn ghost block" style={{ marginTop: 12 }} onClick={() => void makeFiche(unitFiche(unit, data))}>
        <Drawn name="fiche" className="ic" />
        Faire une fiche
      </button>
      <button className="btn block" style={{ marginTop: 8 }} onClick={() => setStep('build')}>
        À toi de construire
      </button>
    </div>
  )
}

// ---------- Paires pièges ----------

const TRAP_ROUND = 8

interface TrapQ {
  phrase: VerbPhrase
  right: string
  wrong: string
  options: string[]
  cardId: string
  tense: string
}

/**
 * Deux formes proches (pus / pude, vi / vim, falamos / falámos) : la phrase et son sens en français,
 * on choisit la bonne. Une erreur compte sur la forme ; une bonne réponse ne change pas le planning.
 */
function TrapRound({ cards, onExit }: { cards: Map<string, CardRecord>; onExit: () => void }) {
  const data = verbData()
  const say = useSpeak()
  const [round, setRound] = useState(0)
  const qs = useMemo(() => {
    const rng = mulberry32((Date.now() + round) & 0xffffffff)
    const pairs = readyTraps(data, cards)
    const out: TrapQ[] = []
    for (let k = 0; k < TRAP_ROUND && pairs.length; k++) {
      const pair = pairs[k % pairs.length]
      const side = rng() < 0.5 ? 0 : 1
      const [inf, t, p] = pair[side]
      const [oinf, ot, op] = pair[1 - side]
      const v = data.verbs[inf]
      const phrase = v.phrases?.[t]?.[p]
      const right = v.tenses[t][p]
      const wrong = data.verbs[oinf].tenses[ot][op]
      if (!phrase) continue
      out.push({ phrase, right, wrong, options: shuffle([right, wrong], rng), cardId: cardIdFor(v, t, p, data).id, tense: t })
    }
    return shuffle(out, rng)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [round])
  const [i, setI] = useState(0)
  const [picked, setPicked] = useState<string | null>(null)
  const [score, setScore] = useState(0)
  const q = qs[i]

  if (!q)
    return (
      <div className="page">
        <h1>Paires pièges</h1>
        <div className="card" style={{ textAlign: 'center' }}>
          <div style={{ fontSize: 40, fontWeight: 800 }}>
            {score} / {qs.length}
          </div>
          <div className="muted">bien distinguées</div>
        </div>
        <button
          className="btn block"
          onClick={() => {
            setI(0)
            setScore(0)
            setPicked(null)
            setRound((r) => r + 1)
          }}
        >
          Encore une
        </button>
        <button className="btn ghost block" style={{ marginTop: 8 }} onClick={onExit}>
          Retour aux verbes
        </button>
      </div>
    )

  const [before, after] = splitAt(q.phrase)
  const pick = (o: string) => {
    if (picked) return
    setPicked(o)
    void say(q.phrase.pt).catch(() => undefined)
    if (o === q.right) setScore((n) => n + 1)
    else void recordVerbCard(q.cardId, Rating.Again, false, new Date(), { mode: 'piege', tense: q.tense, given: o })
  }
  return (
    <div className="page">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <button className="btn ghost small" onClick={onExit}>
          <Drawn name="close" className="ic" />Arrêter
        </button>
        <span className="small muted">
          {i + 1} / {qs.length}
        </span>
      </div>
      <div className="drill-prompt phrase">
        <div className="who">{q.phrase.cue}</div>
        <div className="what">{q.phrase.gloss}</div>
      </div>
      <div className="drill-blank" lang="pt-PT">
        {before}
        <span className={`blank${picked ? ' filled' : ''}`}>{picked ? q.right : '____'}</span>
        {after}
      </div>
      <div className="choices trap-choices">
        {q.options.map((o) => (
          <button
            key={o}
            lang="pt-PT"
            className={`choice${picked ? (o === q.right ? ' right' : o === picked ? ' wrong' : '') : ''}`}
            data-correct={TEST && o === q.right ? 'true' : undefined}
            disabled={!!picked}
            onClick={() => pick(o)}
          >
            {o}
          </button>
        ))}
      </div>
      {picked && (
        <button
          className="btn block"
          style={{ marginTop: 12 }}
          onClick={() => {
            setPicked(null)
            setI((n) => n + 1)
          }}
        >
          Continuer
        </button>
      )}
    </div>
  )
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

// ---------- Manche de conjugaison de la leçon du jour ----------

/** Jour de la dernière manche faite en fin de leçon : une seule par jour. */
export const LESSON_CONJ_KEY = 'fala.lessonConjDay'

/** La manche de conjugaison est-elle encore à faire aujourd'hui ? */
export function lessonConjDue(now = new Date()): boolean {
  return localStorage.getItem(LESSON_CONJ_KEY) !== dayKey(now)
}

/**
 * Fin de la première leçon du jour : une règle à découvrir s'il y en a une (discoverTarget),
 * sinon une manche d'une minute de Conjugaison, comme « S’entraîner »
 * (formes ratées d'abord, unités ouvertes mélangées), sans passer par l'onglet. Rien à travailler
 * (aucun verbe appris) : on passe tout de suite à la suite.
 */
export function LessonConjRound({ onDone }: { onDone: () => void }) {
  const data = verbData()
  const { catalog } = useApp()
  const [round, setRound] = useState<{ items: DrillItem[]; cards: Map<string, CardRecord>; discover?: VerbUnit; known: string[] } | null>(null)
  const [mode] = useState<Mode>(() => (localStorage.getItem(MODE_KEY) === 'ecrit' ? 'ecrit' : 'oral'))
  const finish = () => {
    localStorage.setItem(LESSON_CONJ_KEY, dayKey(new Date()))
    onDone()
  }
  useEffect(() => {
    void getCards().then((c) => {
      const rng = mulberry32(Date.now() & 0xffffffff)
      const opened = openUnits(data, c)
      const known = knownVerbs(catalog.items, c, data, verbOf)
      const pool = [...new Set([...known, ...unitVerbs(data, opened)])]
      // Une règle à découvrir (nouveau temps ou famille) passe avant la manche : 30 s, puis on construit.
      const discover = known.length ? discoverTarget(data, c, seenUnits()) : null
      if (discover) {
        setRound({ items: [], cards: c, discover, known })
        return
      }
      const items = pool.length ? withReplies(pickDrill(data, pool, openTenses(data, c), c, DRILL_SIZE, rng, new Date(), (id) => cardAllowed(id, data, opened)), rng) : []
      if (!items.length) finish()
      else setRound({ items, cards: c, known })
    }, finish)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useHideSardiFab(true)
  if (!round) return null
  if (round.discover) return <UnitIntro lesson unit={round.discover} known={round.known} cards={round.cards} mode={mode} onExit={finish} />
  return (
    <VerbDrill
      timed
      items={round.items}
      mode={mode}
      tenses={openTenses(data, round.cards)}
      allow={(id) => cardAllowed(id, data, openUnits(data, round.cards))}
      onExit={finish}
      onAgain={finish}
      onFinish={finish}
    />
  )
}

/**
 * Accueil : Sardi annonce la règle qui sera découverte à la fin de la prochaine leçon (18/12).
 * Toucher la carte lance la leçon. Rien si la manche du jour est faite ou s'il n'y a rien à découvrir.
 */
export function ConjDiscoverCard({ onLesson }: { onLesson: () => void }) {
  const data = verbData()
  const { catalog } = useApp()
  const [unit, setUnit] = useState<VerbUnit | null>(null)
  useEffect(() => {
    if (!lessonConjDue()) return
    void getCards().then((c) => {
      if (!knownVerbs(catalog.items, c, data, verbOf).length) return
      setUnit(discoverTarget(data, c, seenUnits()))
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catalog])
  if (!unit) return null
  return (
    <button className="conj-home" onClick={onLesson} aria-label={`Règle à découvrir dans ta leçon : ${shortTense(unit.tense)}, ${unit.ex}`}>
      <Sardi size={56} bubbles={false} />
      <span>
        <b>Nouvelle règle de conjugaison</b>
        <small>
          {shortTense(unit.tense)} · <span lang="pt-PT">{unit.ex}</span>
        </small>
      </span>
      <span className="wk-go" aria-hidden>
        ›
      </span>
    </button>
  )
}
