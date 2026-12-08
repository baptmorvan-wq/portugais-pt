// Écran « Progrès » : où j'en suis, ce que je retiens vraiment, où je me trompe.
// Inspiré des statistiques d'Anki / AlgoApp (rétention, prévisions, calendrier d'activité)
// avec une présentation plus ludique (chiffres qui s'animent, phrases de synthèse).
import { useEffect, useState, type ReactNode } from 'react'
import { getAnalytics } from '../data/repo'
import type { Analytics, Rate } from '../core/analytics'
import { LONG_RULE, MASTER_RULE } from '../core/memory'
import { useApp } from './context'
import { Drawn } from './Drawn'

type Tab = 'resume' | 'memoire' | 'erreurs'

const MONTHS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.']
const DAYS = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.']

function parseDay(k: string): Date {
  const [y, m, d] = k.split('-').map(Number)
  return new Date(y, m - 1, d)
}
const fmtDay = (k: string) => {
  const d = parseDay(k)
  return `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`
}
const pct = (x: number) => `${Math.round(x * 100)} %`
const plural = (n: number, one: string, many = one + 's') => `${n} ${n > 1 ? many : one}`

function fmtDuration(ms: number): string {
  const min = Math.round(ms / 60000)
  if (min < 60) return `${min} min`
  const h = Math.floor(min / 60)
  return `${h} h ${String(min % 60).padStart(2, '0')}`
}

/** Nombre qui monte de 0 à sa valeur (désactivé si les animations sont coupées). */
function CountUp({ value, format = (v: number) => String(Math.round(v)) }: { value: number; format?: (v: number) => string }) {
  const { settings } = useApp()
  const reduce = !settings.animations || (typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [v, setV] = useState(reduce ? value : 0)
  useEffect(() => {
    if (reduce) return setV(value)
    let raf = 0
    const t0 = performance.now()
    const tick = (t: number) => {
      const p = Math.min(1, (t - t0) / 900)
      setV(value * (1 - Math.pow(1 - p, 3)))
      if (p < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [value, reduce])
  return <>{format(v)}</>
}

/** Ligne d'information sous un graphique : on touche une barre ou une case pour la lire. */
function useTip(initial: string) {
  const [tip, setTip] = useState<string | null>(null)
  const caption = (
    <div className="pg-tip small" aria-live="polite">
      {tip ?? <span className="muted">{initial}</span>}
    </div>
  )
  return { tip, setTip, caption }
}

export function ProgressScreen({ onBack, onHard }: { onBack: () => void; onHard: () => void }) {
  const { catalog } = useApp()
  const [a, setA] = useState<Analytics | null>(null)
  const [tab, setTab] = useState<Tab>('resume')

  useEffect(() => {
    getAnalytics(catalog).then(setA)
  }, [catalog])

  return (
    <div className="page pg">
      <div className="row" style={{ gap: 10, alignItems: 'center' }}>
        <button className="icon-btn" onClick={onBack} aria-label="Retour à l’accueil">
          ‹
        </button>
        <h1 style={{ margin: 0 }}>Tes progrès</h1>
      </div>

      <div className="pg-seg" role="tablist" aria-label="Sections">
        {(
          [
            ['resume', 'Résumé'],
            ['memoire', 'Mémoire'],
            ['erreurs', 'Erreurs'],
          ] as const
        ).map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </div>

      {!a ? (
        <div aria-busy="true" style={{ minHeight: 300 }} />
      ) : a.totalAnswers === 0 ? (
        <div className="card" style={{ marginTop: 16, textAlign: 'center' }}>
          <div style={{ fontSize: 40 }} aria-hidden>
            <Drawn name="chart" size={56} />
          </div>
          <b>Pas encore de chiffres</b>
          <p className="small muted">Fais une première séance : chaque réponse alimente tes statistiques (mémoire, erreurs, vitesse).</p>
        </div>
      ) : tab === 'resume' ? (
        <Resume a={a} />
      ) : tab === 'memoire' ? (
        <Memoire a={a} />
      ) : (
        <Erreurs a={a} onHard={onHard} />
      )}
    </div>
  )
}

// ---------------- Résumé ----------------

function Resume({ a }: { a: Analytics }) {
  const delta = a.retention.n >= 10 && a.retention.prevN >= 10 ? Math.round((a.retention.rate - a.retention.prevRate) * 100) : null
  return (
    <>
      <div className="pg-kpis">
        <Kpi tone="blue" label="mots appris" value={<CountUp value={a.learned} />} />
        <Kpi
          tone="mint"
          label="retenus d’un jour à l’autre"
          value={a.retention.n ? <CountUp value={a.retention.rate * 100} format={(v) => `${Math.round(v)} %`} /> : '–'}
          sub={delta !== null ? `${delta >= 0 ? '+' : ''}${delta} pts vs mois dernier` : a.retention.n ? `sur ${plural(a.retention.n, 'rappel')} (30 j)` : 'dès demain'}
        />
        <Kpi tone="sun" label="jours actifs" value={<CountUp value={a.activeDays} />} sub={`record : ${plural(a.bestStreak, 'jour')} d’affilée`} />
        <Kpi tone="violet" label="à répondre" value={fmtDuration(a.studyMs)} sub={`${a.totalAnswers} réponses · ${pct(a.totalCorrect / a.totalAnswers)} justes`} />
      </div>

      {a.insights.length > 0 && (
        <>
          <h2>Ce que disent tes chiffres</h2>
          <div className="card pg-insights">
            {a.insights.map((t) => (
              <p key={t}>{t}</p>
            ))}
          </div>
        </>
      )}

      <h2>Ton activité</h2>
      <div className="card">
        <Heatmap data={a.heatmap} />
      </div>

      <h2>Réussite sur 30 jours</h2>
      <div className="card">
        <DailyRate data={a.daily} />
      </div>
    </>
  )
}

function Kpi({ tone, label, value, sub }: { tone: string; label: string; value: ReactNode; sub?: string }) {
  return (
    <div className={`pg-kpi ${tone}`}>
      <i aria-hidden />
      <b>{value}</b>
      <span>{label}</span>
      {sub && <small>{sub}</small>}
    </div>
  )
}

function Heatmap({ data }: { data: Analytics['heatmap'] }) {
  const { caption, setTip, tip } = useTip('Touche une case pour voir le détail.')
  const max = Math.max(1, ...data.map((d) => d.n))
  const weeks: Analytics['heatmap'][] = []
  for (let i = 0; i < data.length; i += 7) weeks.push(data.slice(i, i + 7))
  const level = (n: number) => (n === 0 ? 0 : Math.min(4, Math.ceil((n / max) * 4)))
  const now = new Date()
  const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  return (
    <>
      <div className="pg-heat" role="img" aria-label="Calendrier d’activité des 18 dernières semaines">
        <div className="pg-heat-days" aria-hidden>
          <span>L</span>
          <span />
          <span>M</span>
          <span />
          <span>V</span>
          <span />
          <span />
        </div>
        {weeks.map((w) => (
          <div key={w[0].day} className="pg-heat-col">
            {w.map((d) => {
              const future = d.day > todayKey
              return (
                <button
                  key={d.day}
                  className={`pg-cell l${level(d.n)}${d.day === todayKey ? ' today' : ''}${tip?.startsWith(fmtDay(d.day)) ? ' sel' : ''}`}
                  disabled={future}
                  aria-label={`${fmtDay(d.day)} : ${d.n} réponses`}
                  onClick={() => setTip(`${fmtDay(d.day)} : ${d.n ? `${plural(d.n, 'réponse')}, ${pct(d.ok / d.n)} justes` : 'pas d’activité'}`)}
                />
              )
            })}
          </div>
        ))}
      </div>
      <div className="row spread small muted" style={{ marginTop: 6 }}>
        <span>{MONTHS[parseDay(data[0].day).getMonth()]}</span>
        <span className="pg-heat-legend" aria-hidden>
          moins <i className="pg-cell l0" />
          <i className="pg-cell l1" />
          <i className="pg-cell l2" />
          <i className="pg-cell l3" />
          <i className="pg-cell l4" /> plus
        </span>
      </div>
      {caption}
    </>
  )
}

function DailyRate({ data }: { data: Analytics['daily'] }) {
  const { caption, setTip } = useTip('Touche une colonne pour voir le jour.')
  const [sel, setSel] = useState<number | null>(null)
  const w = 300
  const h = 110
  const pad = 4
  const x = (i: number) => pad + (i / (data.length - 1)) * (w - 2 * pad)
  const y = (r: number) => h - 6 - r * (h - 16)
  const pts = data.map((d, i) => (d.n ? { i, r: d.ok / d.n } : null)).filter(Boolean) as { i: number; r: number }[]
  const path = pts.map((p, k) => `${k ? 'L' : 'M'}${x(p.i).toFixed(1)},${y(p.r).toFixed(1)}`).join(' ')
  const pick = (i: number) => {
    setSel(i)
    const d = data[i]
    setTip(`${fmtDay(d.day)} : ${d.n ? `${pct(d.ok / d.n)} de réussite sur ${plural(d.n, 'réponse')}` : 'pas d’activité'}`)
  }
  return (
    <>
      <svg viewBox={`0 0 ${w} ${h}`} width="100%" className="pg-chart" role="img" aria-label="Taux de bonnes réponses par jour sur 30 jours">
        {[0, 0.5, 1].map((r) => (
          <g key={r}>
            <line x1={pad} x2={w - pad} y1={y(r)} y2={y(r)} className="pg-grid" />
            <text x={w - pad} y={y(r) - 3} textAnchor="end" className="pg-axis">
              {r * 100} %
            </text>
          </g>
        ))}
        {sel !== null && <line x1={x(sel)} x2={x(sel)} y1={6} y2={h - 6} className="pg-cross" />}
        <path d={path} className="pg-line draw" pathLength={1} />
        {pts.map((p) => (
          <circle key={p.i} cx={x(p.i)} cy={y(p.r)} r={sel === p.i ? 5 : 3.5} className="pg-dot" />
        ))}
        {data.map((_, i) => (
          <rect key={i} x={x(i) - w / data.length / 2} y={0} width={w / data.length} height={h} fill="transparent" onClick={() => pick(i)} />
        ))}
      </svg>
      <div className="row spread small muted">
        <span>il y a 30 jours</span>
        <span>aujourd’hui</span>
      </div>
      {caption}
    </>
  )
}

// ---------------- Mémoire ----------------

const LEVELS: [keyof Analytics['levels'], string, string][] = [
  ['enCours', 'En cours', 'lv-cours'],
  ['court', 'Court terme', 'lv-court'],
  ['long', 'Long terme', 'lv-long'],
  ['maitrise', 'Maîtrisé', 'lv-maitrise'],
]

function Memoire({ a }: { a: Analytics }) {
  const total = LEVELS.reduce((s, [k]) => s + a.levels[k], 0)
  return (
    <>
      <h2>Où en sont tes mots</h2>
      <div className="card">
        <div className="pg-stack" role="img" aria-label={LEVELS.map(([k, l]) => `${l} : ${a.levels[k]}`).join(', ')}>
          {LEVELS.map(([k, , cls]) =>
            a.levels[k] ? <div key={k} className={cls} style={{ flexGrow: a.levels[k] }} /> : null,
          )}
          {total === 0 && <div className="lv-empty" style={{ flexGrow: 1 }} />}
        </div>
        <div className="pg-legend">
          {LEVELS.map(([k, label, cls]) => (
            <div key={k}>
              <i className={cls} aria-hidden />
              <span>{label}</span>
              <b>{a.levels[k]}</b>
            </div>
          ))}
        </div>
        <p className="small muted" style={{ marginBottom: 0 }}>
          Encore {plural(a.levels.aDecouvrir, 'mot')} à découvrir.
        </p>
        <details className="pg-details">
          <summary className="small">Comment un mot change de niveau ?</summary>
          <p className="small">{LONG_RULE}</p>
          <p className="small">{MASTER_RULE}</p>
        </details>
      </div>

      <div className="pg-kpis" style={{ marginTop: 14 }}>
        <Kpi tone="mint" label="de chances de t’en souvenir aujourd’hui" value={a.learned ? <CountUp value={a.recallToday * 100} format={(v) => `${Math.round(v)} %`} /> : '–'} sub="moyenne sur tes mots appris" />
        <Kpi tone="coral" label="mots en train de s’effacer" value={<CountUp value={a.atRisk} />} sub="moins de 80 % de chances" />
      </div>

      <h2>Ton vocabulaire sur 60 jours</h2>
      <div className="card">
        <Growth data={a.growth} />
      </div>

      <h2>Révisions à venir</h2>
      <div className="card">
        <Forecast data={a.forecast} />
      </div>

      {a.speed.some((s) => s.n >= 5) && (
        <>
          <h2>Vitesse de réponse</h2>
          <div className="card">
            <Speed data={a.speed} />
          </div>
        </>
      )}
    </>
  )
}

function Growth({ data }: { data: Analytics['growth'] }) {
  const { caption, setTip } = useTip('Touche la courbe pour voir un jour.')
  const [sel, setSel] = useState<number | null>(null)
  const w = 300
  const h = 130
  const max = Math.max(5, ...data.map((d) => d.learned))
  const x = (i: number) => 4 + (i / (data.length - 1)) * 250
  const y = (v: number) => h - 8 - (v / max) * (h - 20)
  const line = (f: (d: (typeof data)[0]) => number) => data.map((d, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(f(d)).toFixed(1)}`).join(' ')
  const area = `${line((d) => d.learned)} L${x(data.length - 1)},${h - 8} L${x(0)},${h - 8} Z`
  const last = data[data.length - 1]
  const pick = (i: number) => {
    setSel(i)
    setTip(`${fmtDay(data[i].day)} : ${plural(data[i].learned, 'mot appris', 'mots appris')}, dont ${data[i].solid} en long terme ou maîtrisés`)
  }
  return (
    <>
      <svg viewBox={`0 0 ${w} ${h}`} width="100%" className="pg-chart" role="img" aria-label={`Vocabulaire : ${last.learned} mots appris, dont ${last.solid} retenus à long terme`}>
        <line x1={4} x2={254} y1={h - 8} y2={h - 8} className="pg-grid" />
        <path d={area} className="pg-area" />
        <path d={line((d) => d.learned)} className="pg-line draw" pathLength={1} />
        <path d={line((d) => d.solid)} className="pg-line solid draw" pathLength={1} />
        {sel !== null && <line x1={x(sel)} x2={x(sel)} y1={6} y2={h - 8} className="pg-cross" />}
        <text x={x(data.length - 1) + 6} y={y(last.learned) + 4} className="pg-end">
          {last.learned}
        </text>
        <text x={x(data.length - 1) + 6} y={Math.max(y(last.solid) + 4, y(last.learned) + 18)} className="pg-end">
          {last.solid}
        </text>
        {data.map((_, i) => (
          <rect key={i} x={x(i) - 2.5} y={0} width={5} height={h} fill="transparent" onClick={() => pick(i)} />
        ))}
      </svg>
      <div className="pg-legend inline">
        <div>
          <i className="lv-line" aria-hidden />
          <span>Appris</span>
        </div>
        <div>
          <i className="lv-line solid" aria-hidden />
          <span>Long terme ou maîtrisés</span>
        </div>
      </div>
      {caption}
    </>
  )
}

function Forecast({ data }: { data: Analytics['forecast'] }) {
  const { caption, setTip } = useTip(`Aujourd’hui : ${plural(data[0].n, 'mot')} à revoir. Touche une barre pour un autre jour.`)
  const [sel, setSel] = useState<number | null>(null)
  const max = Math.max(1, ...data.map((d) => d.n))
  return (
    <>
      <div className="pg-bars" role="img" aria-label={`Révisions prévues : ${data.map((d) => `${fmtDay(d.day)} ${d.n}`).join(', ')}`}>
        {data.map((d, i) => (
          <button
            key={d.day}
            className={`${i === 0 ? 'today' : ''}${sel === i ? ' sel' : ''}`}
            aria-label={`${fmtDay(d.day)} : ${d.n}`}
            onClick={() => {
              setSel(i)
              setTip(`${i === 0 ? 'Aujourd’hui' : i === 1 ? 'Demain' : fmtDay(d.day)} : ${plural(d.n, 'mot')} à revoir`)
            }}
          >
            <span style={{ height: `${d.n ? Math.max(6, (d.n / max) * 100) : 2}%`, animationDelay: `${i * 25}ms` }} />
          </button>
        ))}
      </div>
      <div className="row spread small muted" style={{ marginTop: 6 }}>
        <span>aujourd’hui</span>
        <span>dans 2 semaines</span>
      </div>
      {caption}
    </>
  )
}

function Speed({ data }: { data: Analytics['speed'] }) {
  const pts = data.map((d, i) => ({ ...d, i })).filter((d) => d.n >= 5)
  const max = Math.max(1000, ...pts.map((p) => p.ms))
  const w = 300
  const h = 90
  const x = (i: number) => 6 + (i / (data.length - 1)) * 260
  const y = (ms: number) => h - 8 - (ms / max) * (h - 22)
  const s = (ms: number) => `${(ms / 1000).toFixed(1).replace('.', ',')} s`
  const last = pts[pts.length - 1]
  return (
    <>
      <svg viewBox={`0 0 ${w} ${h}`} width="100%" className="pg-chart" role="img" aria-label={`Temps de réponse médian par semaine, dernière semaine ${s(last.ms)}`}>
        <line x1={6} x2={266} y1={h - 8} y2={h - 8} className="pg-grid" />
        <path d={pts.map((p, k) => `${k ? 'L' : 'M'}${x(p.i)},${y(p.ms)}`).join(' ')} className="pg-line draw" pathLength={1} />
        {pts.map((p) => (
          <circle key={p.i} cx={x(p.i)} cy={y(p.ms)} r={3.5} className="pg-dot" />
        ))}
        <text x={x(last.i) + 7} y={y(last.ms) + 4} className="pg-end">
          {s(last.ms)}
        </text>
      </svg>
      <p className="small muted" style={{ margin: '4px 0 0' }}>
        Temps médian d’une bonne réponse, semaine par semaine (8 semaines). Plus il baisse, plus les mots deviennent automatiques.
      </p>
    </>
  )
}

// ---------------- Erreurs ----------------

function Erreurs({ a, onHard }: { a: Analytics; onHard: () => void }) {
  const { catalog } = useApp()
  return (
    <>
      <p className="small muted" style={{ marginTop: 14 }}>
        Taux de bonnes réponses, du plus faible au plus fort. Toutes tes réponses comptent, y compris pendant l’apprentissage.
      </p>
      <RateList title="Par type d’exercice" rows={a.byExercise} />
      <RateList title="Par nature de mot" rows={a.byKind} />
      {a.byTense.length > 0 && <RateList title="Par temps verbal" rows={a.byTense} />}
      {a.byTheme.length > 0 && <RateList title="Thèmes les plus difficiles" rows={a.byTheme.slice(0, 5)} />}
      <RateList title="Selon le moment de la journée" rows={a.byHour.filter((r) => r.n > 0)} />

      {a.worstWords.length > 0 && (
        <>
          <h2>Les mots qui te résistent</h2>
          <div className="card pg-words">
            {a.worstWords.map((w) => (
              <div key={w.id} className="pg-word">
                <div>
                  <b lang="pt-PT">{w.pt}</b>
                  {w.hard && <span className="badge hard">difficile</span>}
                  <div className="small muted">{w.fr}</div>
                </div>
                <div className="pg-word-score">
                  <b>{plural(w.wrong, 'erreur')}</b>
                  <span className="small muted">sur {w.n}</span>
                </div>
              </div>
            ))}
            {a.worstWords.some((w) => w.hard) && (
              <button className="btn coral block" style={{ marginTop: 12 }} onClick={onHard}>
                Retravailler mes mots difficiles
              </button>
            )}
          </div>
        </>
      )}

      {a.confusions.length > 0 && (
        <>
          <h2>Tes confusions</h2>
          <div className="card pg-words">
            {a.confusions.map((c) => (
              <div key={`${c.id}|${c.given}`} className="pg-conf">
                <div>
                  <span className="pg-wrong" lang={c.fr ? 'fr' : 'pt-PT'}>
                    {c.given}
                  </span>
                  <span className="muted"> au lieu de </span>
                  <b className="pg-right" lang={c.fr ? 'fr' : 'pt-PT'}>
                    {c.expected}
                  </b>
                  {c.fr && (
                    <div className="small muted" lang="pt-PT">
                      ({catalog.byId.get(c.id)?.pt})
                    </div>
                  )}
                </div>
                {c.count > 1 && <span className="badge soft">×{c.count}</span>}
              </div>
            ))}
          </div>
        </>
      )}
    </>
  )
}

function RateList({ title, rows }: { title: string; rows: Rate[] }) {
  if (!rows.length) return null
  return (
    <>
      <h2>{title}</h2>
      <div className="card pg-rates">
        {rows.map((r, i) => (
          <div key={r.key} className="pg-rate">
            <div className="row spread">
              <span>{r.label}</span>
              <span>
                <b>{pct(r.rate)}</b> <span className="small muted">· {r.n}</span>
              </span>
            </div>
            <div className="pg-meter" aria-hidden>
              <div style={{ width: `${Math.max(2, r.rate * 100)}%`, animationDelay: `${i * 50}ms` }} />
            </div>
          </div>
        ))}
      </div>
    </>
  )
}
