// Repère « Mon niveau » : bandeau sur l'accueil + volet détaillé avec le test éclair.
// Calcul dans core/level.ts.
import { useEffect, useMemo, useState } from 'react'
import { getLevelReport, loadLevelData, saveLevelTest } from '../data/repo'
import { drawTest, LEVELS, scoreTest, testDue, type LevelData, type LevelReport } from '../core/level'
import { useApp } from './context'
import { Drawn } from './Drawn'
import { Sardi } from './Sardi'

const SHORT: Record<string, string> = {
  'Présent': 'Présent',
  'Futur proche (ir + infinitif)': 'Futur proche',
  'En cours (estar a + infinitif)': 'En train de',
  'Passé (pretérito perfeito)': 'Passé',
  'Imparfait': 'Imparfait',
  'Impératif': 'Impératif',
  'Subjonctif futur': 'Subj. futur',
}

const fmt = (n: number) => n.toLocaleString('fr-FR')
const tenths = (c: number) => Math.max(1, Math.min(10, Math.round(c * 10)))

export function useLevelReport(deps: unknown[] = []): [LevelReport | null, () => void] {
  const { catalog } = useApp()
  const [r, setR] = useState<LevelReport | null>(null)
  const [tick, setTick] = useState(0)
  useEffect(() => {
    let alive = true
    getLevelReport(catalog)
      .then((x) => alive && setR(x))
      .catch(() => undefined)
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catalog, tick, ...deps])
  return [r, () => setTick((t) => t + 1)]
}

/** Rail A1 · A2 · A2+ · B1 · B1+ avec le petit tram à la position. */
export function LevelRail({ pos, small = false }: { pos: number; small?: boolean }) {
  const [shown, setShown] = useState(0)
  useEffect(() => {
    const t = requestAnimationFrame(() => setShown(pos))
    return () => cancelAnimationFrame(t)
  }, [pos])
  const x = Math.max(3, Math.min(97, (shown / LEVELS.length) * 100))
  const here = Math.max(0, Math.min(LEVELS.length - 1, Math.floor(pos + 1e-9)))
  return (
    <div className={`lvl-rail${small ? ' small' : ''}`} role="img" aria-label={`Niveau ${LEVELS[here]}`}>
      <div className="lvl-track">
        <div className="lvl-fill" style={{ width: `${x}%` }} />
        {LEVELS.slice(1).map((l, i) => (
          <span key={l} className={`lvl-stop${pos >= i + 1 ? ' on' : ''}`} style={{ left: `${((i + 1) / LEVELS.length) * 100}%` }} />
        ))}
        <span className="lvl-tram" style={{ left: `${x}%` }}>
          <Drawn name="tram" className="ic" />
        </span>
      </div>
      <div className="lvl-labels">
        {LEVELS.map((l, i) => (
          <span key={l} className={i === here ? 'here' : i < here ? 'past' : ''}>
            {l}
          </span>
        ))}
      </div>
    </div>
  )
}

/** Bandeau de l'accueil : niveau estimé, compréhension, rail. Touche = volet détaillé. */
export function LevelHomeCard({ onOpen, refresh }: { onOpen: () => void; refresh?: unknown }) {
  const [r] = useLevelReport([refresh])
  if (!r) return <div className="lvl-home placeholder" aria-hidden />
  const due = testDue(r.test)
  return (
    <button className="lvl-home" onClick={onOpen} aria-label={`Mon niveau : environ ${r.overall.level}. Voir le détail`}>
      <div className="lvl-home-head">
        <div>
          <div className="lvl-kicker">Mon niveau</div>
          <div className="lvl-big">
            <small>≈</small> {r.overall.level}
          </div>
        </div>
        <div className="lvl-home-side">
          <b>{tenths(r.coverage)} mots sur 10</b>
          <span>compris à l’oral</span>
          {due && <span className="lvl-chip">{r.test ? 'Refaire le test' : 'Test éclair · 4 min'}</span>}
        </div>
      </div>
      <LevelRail pos={r.overall.pos} small />
    </button>
  )
}

type Answer = { w: string; band: number; yes: boolean }

/** Volet détaillé (plein écran par le bas) avec le test éclair. */
export function LevelSheet({ onClose, startTest = false }: { onClose: () => void; startTest?: boolean }) {
  const [r, reload] = useLevelReport()
  const [mode, setMode] = useState<'report' | 'intro' | 'test' | 'done'>(startTest ? 'intro' : 'report')
  const [data, setData] = useState<LevelData | null>(null)
  const [items, setItems] = useState<{ w: string; band: number }[]>([])
  const [answers, setAnswers] = useState<Answer[]>([])
  const [result, setResult] = useState<number | null>(null)

  useEffect(() => {
    loadLevelData().then(setData).catch(() => undefined)
  }, [])

  const begin = () => {
    if (!data) return
    setItems(drawTest(data, Math.random))
    setAnswers([])
    setMode('test')
  }
  const answer = async (yes: boolean) => {
    const it = items[answers.length]
    const next = [...answers, { ...it, yes }]
    setAnswers(next)
    if (next.length < items.length || !data) return
    const real = next.filter((a) => a.band >= 0)
    const fake = next.filter((a) => a.band < 0)
    const t = scoreTest(real, fake.filter((a) => a.yes).length, fake.length, data)
    await saveLevelTest(t)
    setResult(t.words)
    setMode('done')
    reload()
  }

  const step = answers.length
  const current = items[step]

  return (
    <div className="fiche-backdrop lvl-backdrop" onClick={onClose}>
      <div className="fiche-sheet lvl-sheet" role="dialog" aria-label="Mon niveau" onClick={(e) => e.stopPropagation()}>
        <div className="row spread">
          <h2 style={{ margin: 0 }}>{mode === 'report' ? 'Mon niveau' : 'Test éclair'}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Fermer">
            <Drawn name="close" />
          </button>
        </div>

        {mode === 'report' && r && <Report r={r} onTest={() => setMode('intro')} />}

        {mode === 'intro' && (
          <div className="lvl-intro">
            <Sardi size={84} says="Combien de mots connais-tu déjà ?" />
            <p>
              Pour chaque mot, touche <b>Je connais</b> seulement si tu sais ce qu’il veut dire.
            </p>
            <p>Certains mots sont inventés : les dire connus fait baisser le score.</p>
            <button className="btn block cta" onClick={begin} disabled={!data}>
              C’est parti
            </button>
          </div>
        )}

        {mode === 'test' && current && (
          <div className="lvl-test">
            <div className="lvl-test-bar" aria-hidden>
              <div style={{ width: `${(step / items.length) * 100}%` }} />
            </div>
            <div className="muted small" style={{ textAlign: 'center', fontWeight: 700 }}>
              {step + 1} / {items.length}
            </div>
            <div className="lvl-word" key={step} lang="pt-PT">
              {current.w}
            </div>
            <div className="lvl-test-btns">
              <button className="btn ghost" onClick={() => answer(false)}>
                Je ne sais pas
              </button>
              <button className="btn cta" onClick={() => answer(true)}>
                Je connais
              </button>
            </div>
          </div>
        )}

        {mode === 'done' && result !== null && (
          <div className="lvl-intro">
            <Sardi size={84} says="Voilà ton repère !" />
            <div className="lvl-result">
              <b>≈ {fmt(Math.round(result / 10) * 10)}</b> mots connus
            </div>
            <p className="muted small" style={{ textAlign: 'center', margin: 0 }}>
              parmi les 5 000 mots les plus courants
            </p>
            <button className="btn block cta" onClick={() => setMode('report')}>
              Voir mon niveau
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

function Report({ r, onTest }: { r: LevelReport; onTest: () => void }) {
  const next = r.vocab.next
  const lastTest = useMemo(() => (r.test ? new Date(r.test.at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }) : null), [r.test])
  const due = testDue(r.test)
  return (
    <div className="lvl-report">
      <div className="lvl-hero">
        <div className="lvl-big">
          <small>≈</small> {r.overall.level}
        </div>
        <LevelRail pos={r.overall.pos} />
        <p className="lvl-sentence">
          Tu comprends environ <b>{tenths(r.coverage)} mots sur 10</b> dans une conversation courante.
        </p>
      </div>

      <div className="lvl-gauge">
        <div className="lvl-gauge-head">
          <Drawn name="book" className="ic" />
          <b>Vocabulaire</b>
          <span className="lvl-tag">{r.vocab.level}</span>
        </div>
        <div className="lvl-gauge-big">≈ {fmt(Math.round(r.vocab.words / 10) * 10)} mots connus</div>
        <LevelRail pos={r.vocab.pos} small />
        <div className="muted small">
          Vérifiés par Fala : {fmt(r.vocab.fala)}
          {r.vocab.test !== null ? ` · test éclair : ${fmt(r.vocab.test)}` : ''}
        </div>
        {next && next.words > 0 && (
          <div className="lvl-next">
            Encore ≈ {fmt(Math.round(next.words / 10) * 10 || next.words)} mots pour {next.level}
          </div>
        )}
      </div>

      <div className="lvl-gauge">
        <div className="lvl-gauge-head">
          <Drawn name="speak" className="ic" />
          <b>Conjugaison</b>
          <span className="lvl-tag">{r.conj.level}</span>
        </div>
        <div className="lvl-tenses">
          {r.conj.tenses.map((t) => (
            <div key={t.name} className="lvl-tense">
              <span>{SHORT[t.name] ?? t.name}</span>
              <div className="lvl-mini" aria-label={`${Math.round(t.ratio * 100)} %`}>
                <div style={{ width: `${Math.round(t.ratio * 100)}%` }} />
              </div>
              <em>{t.to}</em>
            </div>
          ))}
        </div>
      </div>

      <button className={`btn block ${due ? 'cta' : 'ghost'} lvl-test-cta`} onClick={onTest}>
        {r.test ? 'Refaire le test éclair' : 'Faire le test éclair · 4 min'}
      </button>
      {lastTest && <div className="muted small" style={{ textAlign: 'center' }}>Dernier test : {lastTest}</div>}
    </div>
  )
}
