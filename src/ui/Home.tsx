import { useEffect, useState } from 'react'
import { getStats, loadSession, type Stats } from '../data/repo'
import { syncWidget } from '../platform/widget'
import { syncNotifications } from '../platform/notify'
import { LastChanceBanner, useLastChance } from './LastChance'
import type { SessionState } from '../core/session'
import { useApp } from './context'
import { CountUp } from './Motion'
import { useOnline } from './useOnline'
import { QueueHomeCard } from './TutorQueue'
import { backupDue, saveFullBackup } from '../data/backupFile'
import { RestoreCard } from './AutoBackupUI'
import { LESSON_NEW } from '../core/session'
import { SUCCESS_GOAL, type DailyGoal } from '../core/daily'
import { Drawn } from './Drawn'
import { Flame } from './Flame'
import { useFicheCount } from './Fiches'
import { hideSplash } from '../platform/splash'
import { markHomeReady } from '../platform/startup'
import { ReinstallCard } from './AppUpdate'
import { APP_VERSION } from '../version'
import { WeeklyHomeCard } from './Weekly'
import { StoryCard } from './Story'
import { previewGoal } from './lessonGoal'
import { goalText } from './VerbLearn'
import { setGoalPick, type LessonGoal } from '../core/verbGoal'
import type { Story } from '../core/stories'
import { LevelHomeCard, LevelSheet } from './Level'

interface Props {
  onLesson: () => void
  onResume: (s: SessionState) => void
  onTalk: () => void
  onHard: () => void
  onShowHard: () => void
  onProgress: () => void
  onFiches?: () => void
  onWeekly?: () => void
  onStory?: (s: Story) => void
  onOutside?: () => void
}

const GOAL_KIND_LABEL: Record<LessonGoal['kind'], string> = { verb: 'Verbe', words: 'Mots', review: 'Révision', listen: 'Écoute' }

export function Home({ onLesson, onResume, onTalk, onHard, onShowHard, onProgress, onFiches, onWeekly, onStory, onOutside }: Props) {
  const ficheCount = useFicheCount()
  const [levelOpen, setLevelOpen] = useState(false)
  const [levelTick, setLevelTick] = useState(0)
  const { catalog } = useApp()
  const [stats, setStats] = useState<Stats | null>(null)
  const [saved, setSaved] = useState<SessionState | null>(null)
  const online = useOnline()
  const [backupHidden, setBackupHidden] = useState(false)
  const [lessonGoal, setLessonGoal] = useState<LessonGoal | null>(null)
  const [goalChoices, setGoalChoices] = useState<LessonGoal[]>([])
  const [changing, setChanging] = useState(false)
  useEffect(() => {
    previewGoal(catalog).then(
      (p) => {
        setLessonGoal(p.goal)
        setGoalChoices(p.choices)
      },
      () => setLessonGoal(null),
    )
  }, [catalog])
  const chooseGoal = (g: LessonGoal) => {
    setGoalPick(g.kind)
    setLessonGoal(g)
    setChanging(false)
  }

  useEffect(() => {
    getStats(catalog).then((s) => {
      setStats(s)
      void syncWidget(catalog, s.hard).then(() => syncNotifications(catalog, s))
    })
    loadSession().then((s) => setSaved(s && s.items.some((i) => !i.done) ? s : null))
  }, [catalog])

  const lastChance = useLastChance(!!stats && stats.lessonsToday > 0)

  useEffect(() => {
    if (stats)
      requestAnimationFrame(() => {
        hideSplash()
        markHomeReady()
      })
  }, [stats])

  if (!stats) return <div className="page" aria-busy="true" />

  const maxBar = Math.max(1, ...stats.recent.map((d) => d.learned + d.reviewed))
  const hour = new Date().getHours()
  const lessonsToday = stats.lessonsToday
  const goal = stats.goal
  // Leçons calibrées en temps (core/lessonTime.ts) : toutes les révisions du jour, réparties sur les leçons.
  const reviews = stats.due
  const fresh = Math.min(goal.newLeft, stats.learned === 0 ? 5 : lessonGoal?.kind === 'words' ? lessonGoal.n : lessonGoal ? 0 : LESSON_NEW)
  const hello = hour < 12 ? 'Bom dia' : hour < 20 ? 'Boa tarde' : 'Boa noite'

  return (
    <div className="page">
      <div className="app-version" aria-label={`Version ${APP_VERSION}`}>
        V{APP_VERSION}
      </div>
      <div className="home-top">
        <div className="brand">
          <div className="brand-mark" aria-hidden>
            F
          </div>
          <div>
            <div className="muted small" style={{ fontWeight: 800 }}>
              {hello} !
            </div>
            <h1 style={{ margin: 0 }}>Fala</h1>
          </div>
        </div>
        <span className={`streak${lessonsToday > 0 ? ' hot' : ''}`} aria-label={`Série de ${stats.streak} jour(s)${lessonsToday > 0 ? '' : ', leçon du jour à faire'}`}>
          {lessonsToday > 0 ? <Flame size={30} /> : <Flame size={24} off />}
          {stats.streak}
        </span>
      </div>

      {!online && (
        <div className="notice info small" role="status" style={{ marginTop: 12 }}>
          Hors ligne : tout marche. Sardi répondra à tes questions quand le réseau revient.
        </div>
      )}
      {stats.learned === 0 && <RestoreCard />}
      <QueueHomeCard />
      {lastChance !== null && <LastChanceBanner left={lastChance} streak={stats.streak} onLesson={saved ? () => onResume(saved) : onLesson} />}

      <LevelHomeCard onOpen={() => setLevelOpen(true)} refresh={levelTick} />
      {levelOpen && (
        <LevelSheet
          onClose={() => {
            setLevelOpen(false)
            setLevelTick((t) => t + 1)
          }}
        />
      )}

      <section className="hero" style={{ marginTop: 16 }} aria-label="Ton vocabulaire">
        <div className="hero-grid">
          <div>
            <div className="small" style={{ fontWeight: 800, opacity: 0.9 }}>
              Mots et expressions appris
            </div>
            <LearnedCounter value={stats.learned} />
            <div className="small" style={{ opacity: 0.9, fontWeight: 600 }}>
              {stats.today.learned > 0 ? `+${stats.today.learned} aujourd’hui · ` : ''}
              {stats.remaining} à découvrir
            </div>
          </div>
          <DailyRing goal={goal} />
        </div>
        <GoalGauges goal={goal} />

        {saved ? (
          <button className="btn block cta" onClick={() => onResume(saved)}>
            Reprendre ma leçon
          </button>
        ) : (
          <button className="btn block cta lesson-cta" onClick={onLesson} disabled={stats.learned === 0 && stats.remaining === 0}>
            <span>{lessonsToday === 0 && !goal.done ? 'Leçon du jour' : 'Encore une leçon'}</span>
            {/* L'objectif de la leçon, annoncé à l'avance (19/12). */}
            <small className="lesson-goal">
              {lessonGoal
                ? [
                    lessonGoal.kind === 'verb'
                      ? `Objectif : ${goalText(lessonGoal).title}`
                      : lessonGoal.kind === 'listen'
                        ? 'Objectif : écoute'
                        : lessonGoal.kind === 'words' && fresh > 0
                          ? `Objectif : ${fresh} nouveau${fresh > 1 ? 'x' : ''} mot${fresh > 1 ? 's' : ''}`
                          : `Objectif : ${reviews > 0 ? 'révisions' : 'entraînement'}`,
                    reviews > 0 ? `${reviews} à revoir` : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')
                : [reviews > 0 ? `${reviews} à revoir` : stats.learned > 0 ? 'entraînement' : '', fresh > 0 ? `${fresh} nouveau${fresh > 1 ? 'x' : ''} mot${fresh > 1 ? 's' : ''}` : '']
                    .filter(Boolean)
                    .join(' · ')}
            </small>
          </button>
        )}
        {/* Choisir un autre objectif pour la prochaine leçon (19/12). */}
        {!saved && lessonGoal && goalChoices.length > 1 && (
          <button className="goal-change" onClick={() => setChanging(true)}>
            Changer d’objectif
          </button>
        )}
      </section>

      {changing && lessonGoal && (
        <div className="fiche-backdrop goal-backdrop" onClick={() => setChanging(false)}>
          <div className="fiche-sheet goal-sheet" role="dialog" aria-label="Objectif de la leçon" onClick={(e) => e.stopPropagation()}>
            <div className="row spread">
              <h2 style={{ margin: 0 }}>Objectif de la leçon</h2>
              <button className="icon-btn" onClick={() => setChanging(false)} aria-label="Fermer">
                <Drawn name="close" />
              </button>
            </div>
            <div className="goal-options">
              {goalChoices.map((g) => {
                const t = goalText(g)
                const on = g.kind === lessonGoal.kind
                return (
                  <button key={g.kind} className={`goal-option${on ? ' on' : ''}`} aria-pressed={on} onClick={() => chooseGoal(g)}>
                    <span className="goal-option-k">{GOAL_KIND_LABEL[g.kind]}</span>
                    <b>{t.title}</b>
                    <small>{t.sub}</small>
                  </button>
                )
              })}
            </div>
          </div>
        </div>
      )}

      {onWeekly && <WeeklyHomeCard onOpen={onWeekly} />}

      <div className="stats">
        <div className="stat mint">
          <i aria-hidden />
          <b>{stats.mastered}</b>
          <span>maîtrisés</span>
        </div>
        <div className="stat sun">
          <i aria-hidden />
          <b>{stats.learning}</b>
          <span>en cours</span>
        </div>
        <div className="stat coral">
          <i aria-hidden />
          <b>{stats.due}</b>
          <span>à réviser</span>
        </div>
      </div>

      <ReinstallCard />
      {onStory && <StoryCard onOpen={onStory} onOutside={onOutside} />}

      {!backupHidden && backupDue(stats.learned) && (
        <div className="card backup-card row spread" style={{ gap: 10, flexWrap: 'wrap' }}>
          <div>
            <b>Sauvegarde de la semaine</b>
            <div className="small muted">Tes progrès dans un fichier, au cas où.</div>
          </div>
          <div className="row" style={{ gap: 8 }}>
            <button className="btn ghost small" onClick={() => setBackupHidden(true)}>
              Plus tard
            </button>
            <button className="btn small" onClick={() => void saveFullBackup().then((ok) => ok && setBackupHidden(true))}>
              Sauvegarder
            </button>
          </div>
        </div>
      )}

      {stats.hard.length > 0 && (
        <>
          <h2>Mots difficiles</h2>
          <div className="card hard-card">
            <div className="row spread" style={{ alignItems: 'baseline' }}>
              <b style={{ fontSize: 18 }}>
                {stats.hard.length} mot{stats.hard.length > 1 ? 's' : ''} à retravailler
              </b>
              <button className="btn ghost small" onClick={onShowHard}>
                Voir la liste
              </button>
            </div>
            <p className="small muted" style={{ margin: '6px 0 10px' }} lang="pt-PT">
              {stats.hard
                .slice(0, 5)
                .map((id) => catalog.byId.get(id)?.pt)
                .filter(Boolean)
                .join(' · ')}
              {stats.hard.length > 5 ? ' …' : ''}
            </p>
            <button className="btn coral block" onClick={onHard}>
              Retravailler mes mots difficiles
            </button>
          </div>
        </>
      )}

      <h2>Tes 14 derniers jours</h2>
      <div className="card">
        <div className="bars" role="img" aria-label="Mots appris et révisés par jour sur 14 jours">
          {stats.recent.map((d, i) => {
            const v = d.learned + d.reviewed
            return (
              <div
                key={d.day}
                className={v === 0 ? 'empty' : i === stats.recent.length - 1 ? 'today' : ''}
                style={{ height: `${Math.max(4, (v / maxBar) * 100)}%` }}
                title={`${d.day} : ${d.learned} appris, ${d.reviewed} révisés`}
              />
            )
          })}
        </div>
        <div className="row spread small muted" style={{ marginTop: 6 }}>
          <span>il y a 2 sem.</span>
          <span>aujourd’hui</span>
        </div>
        <Growth data={stats.growth} />
        <button className="btn ghost block" style={{ marginTop: 12 }} onClick={onProgress}>
          Voir mes statistiques et mes erreurs
        </button>
        {onWeekly && stats.learned > 0 && (
          <button className="btn ghost block home-fiches" style={{ marginTop: 8 }} onClick={onWeekly}>
            <Drawn name="chart" className="ic" />
            Bilan de la semaine
          </button>
        )}
        {ficheCount > 0 && onFiches && (
          <button className="btn ghost block home-fiches" style={{ marginTop: 8 }} onClick={onFiches}>
            <Drawn name="fiche" className="ic" />
            Mes fiches · {ficheCount}
          </button>
        )}
      </div>

      <h2>Parler</h2>
      <button className="talk-card" onClick={onTalk}>
        <span className="emoji" aria-hidden>
          <Drawn name="chat" size={40} />
        </span>
        <span>
          <b style={{ fontSize: 19 }}>Conversations</b>
          <div className="small" style={{ opacity: 0.92, fontWeight: 600 }}>Écoute une réplique et choisis ou dis la bonne réponse.</div>
        </span>
      </button>
    </div>
  )
}

/**
 * Objectif du jour (core/daily.ts) : l'anneau se remplit avec les révisions faites et les
 * nouveaux mots appris, et se ferme quand la journée est finie.
 */
function DailyRing({ goal }: { goal: DailyGoal }) {
  const r = 40
  const c = 2 * Math.PI * r
  const total = goal.reviewsTotal + goal.newDone + goal.newLeft
  const ratio = goal.done || total === 0 ? 1 : Math.min(1, (goal.reviewsDone + goal.newDone) / total)
  return (
    <div className={`ring${goal.done ? ' full' : ''}`} role="img" aria-label={goal.done ? 'Objectif du jour atteint' : `Objectif du jour : ${Math.round(ratio * 100)} %`}>
      <svg viewBox="0 0 92 92">
        <circle className="track" cx="46" cy="46" r={r} fill="none" strokeWidth="9" />
        <circle className="fill" cx="46" cy="46" r={r} fill="none" strokeWidth="9" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - ratio)} />
      </svg>
      <div className="ring-label">
        <b>{goal.done ? '✓' : `${Math.round(ratio * 100)}%`}</b>
        <span>{goal.done ? 'journée finie' : 'objectif'}</span>
      </div>
    </div>
  )
}

/** Les trois jauges de l'objectif du jour : révisions, nouveaux mots, réussite. */
function GoalGauges({ goal }: { goal: DailyGoal }) {
  const pct = goal.success === null ? null : Math.round(goal.success * 100)
  const reviewsFull = goal.reviewsDone >= goal.reviewsTotal
  const newFull = goal.newLeft === 0 && !goal.paused
  const rows: { label: string; value: string; ratio: number; full: boolean; low?: boolean; mark?: number }[] = [
    {
      label: 'Révisions',
      value: goal.reviewsTotal === 0 ? 'aucune' : `${goal.reviewsDone}/${goal.reviewsTotal}`,
      ratio: goal.reviewsTotal === 0 ? 1 : goal.reviewsDone / goal.reviewsTotal,
      full: reviewsFull,
    },
    {
      label: 'Nouveaux mots',
      value: goal.paused ? 'en pause' : `${goal.newDone}/${goal.newDone + goal.newLeft}`,
      ratio: goal.paused ? 0 : goal.newDone + goal.newLeft === 0 ? 1 : goal.newDone / (goal.newDone + goal.newLeft),
      full: newFull,
    },
    {
      label: 'Réussite',
      value: pct === null ? '–' : `${pct} %`,
      ratio: pct === null ? 0 : pct / 100,
      full: pct !== null && pct >= SUCCESS_GOAL * 100,
      low: pct !== null && pct < SUCCESS_GOAL * 100,
      mark: SUCCESS_GOAL,
    },
  ]
  return (
    <div className="goal-gauges" aria-label="Objectif du jour">
      {rows.map((r) => (
        <div key={r.label} className={`gauge${r.full ? ' full' : ''}${r.low ? ' low' : ''}`}>
          <div className="gauge-head">
            <span>{r.label}</span>
            <b>
              {r.value}
              {r.full && r.label !== 'Réussite' ? ' ✓' : ''}
            </b>
          </div>
          <div className="gauge-bar">
            <i style={{ width: `${Math.round(Math.min(1, r.ratio) * 100)}%` }} />
            {r.mark !== undefined && <em style={{ left: `${r.mark * 100}%` }} aria-hidden />}
          </div>
        </div>
      ))}
    </div>
  )
}

function Growth({ data }: { data: { day: string; total: number }[] }) {
  const max = Math.max(1, ...data.map((d) => d.total))
  const w = 300
  const h = 70
  const pts = data.map((d, i) => `${(i / (data.length - 1)) * w},${h - (d.total / max) * (h - 6) - 3}`).join(' ')
  const first = data[0]?.total ?? 0
  const last = data[data.length - 1]?.total ?? 0
  return (
    <div style={{ marginTop: 14 }}>
      <div className="small" style={{ fontWeight: 700 }}>
        Vocabulaire sur 30 jours : {first} → {last} mots
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} width="100%" height={h} role="img" aria-label={`Vocabulaire passé de ${first} à ${last} mots en 30 jours`}>
        <polyline points={pts} fill="none" stroke="var(--mint)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
      </svg>
    </div>
  )
}

/** Nombre de mots appris : défile depuis la dernière visite et affiche le gain (« +5 »). */
function LearnedCounter({ value }: { value: number }) {
  const [from] = useState(() => {
    try {
      const v = Number(localStorage.getItem('fala.lastLearned'))
      return Number.isFinite(v) && v > 0 && v < value ? v : value
    } catch {
      return value
    }
  })
  useEffect(() => {
    try {
      localStorage.setItem('fala.lastLearned', String(value))
    } catch {
      /* rien */
    }
  }, [value])
  return (
    <div className="big-row">
      <div className="big-number" data-value={value}>
        <CountUp from={from} to={value} ms={1100} delay={250} />
      </div>
      {value > from && <span className="gain-pill">+{value - from}</span>}
    </div>
  )
}
