import { useEffect, useState } from 'react'
import { getCards, getStats, loadSession, type Stats } from '../data/repo'
import type { SessionState } from '../core/session'
import { useApp } from './context'
import { IconFlame } from './icons'
import { Lottie } from './Lottie'
import { CountUp } from './Motion'
import { useOnline } from './useOnline'
import { QueueHomeCard } from './TutorQueue'
import { LESSON_SIZE } from '../core/practice'

interface Props {
  onReview: () => void
  onLearn: (target: number) => void
  onResume: (s: SessionState) => void
  onTalk: () => void
  onHard: () => void
  onShowHard: () => void
  onPractice: () => void
  onProgress: () => void
}

export function Home({ onReview, onLearn, onResume, onTalk, onHard, onShowHard, onPractice, onProgress }: Props) {
  const { catalog } = useApp()
  const [stats, setStats] = useState<Stats | null>(null)
  const [saved, setSaved] = useState<SessionState | null>(null)
  const [unfinished, setUnfinished] = useState(0)
  const online = useOnline()

  useEffect(() => {
    getStats(catalog).then(setStats)
    loadSession().then((s) => setSaved(s && s.items.some((i) => !i.done) ? s : null))
    getCards().then((c) => setUnfinished([...c.values()].filter((x) => !x.learnedAt).length))
  }, [catalog])

  if (!stats) return <div className="page" aria-busy="true" />

  const reviewCount = stats.due + unfinished
  const maxBar = Math.max(1, ...stats.recent.map((d) => d.learned + d.reviewed))
  const hour = new Date().getHours()
  const todayDone = stats.today.learned + stats.today.reviewed + (stats.today.practiced ?? 0)
  const lessonsToday = stats.today.lessons ?? 0
  const hello = hour < 12 ? 'Bom dia' : hour < 20 ? 'Boa tarde' : 'Boa noite'

  return (
    <div className="page">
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
        <span className={`streak${stats.streak > 0 ? ' hot' : ''}`} aria-label={`Série de ${stats.streak} jour(s)`}>
          {stats.streak > 0 ? <Lottie name="fire" size={26} /> : <IconFlame width={20} height={20} />}
          {stats.streak}
        </span>
      </div>

      {!online && (
        <div className="notice info small" role="status" style={{ marginTop: 12 }}>
          Hors ligne : tu peux réviser et apprendre normalement. Pose quand même tes questions au robot 🤖 : il y répondra quand tu auras du réseau.
        </div>
      )}
      <QueueHomeCard />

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
          <DailyRing done={todayDone} goal={DAILY_GOAL} />
        </div>

        {saved ? (
          <button className="btn block cta" onClick={() => onResume(saved)}>
            Reprendre ma session
          </button>
        ) : reviewCount > 0 ? (
          <button className="btn block cta" onClick={onReview}>
            Réviser {reviewCount} mot{reviewCount > 1 ? 's' : ''}
          </button>
        ) : stats.remaining === 0 && stats.learned > 0 ? (
          <button className="btn block cta" onClick={onPractice}>
            Lancer une leçon
          </button>
        ) : (
          <button className="btn block cta" onClick={() => onLearn(5)} disabled={stats.remaining === 0}>
            Apprendre de nouveaux mots
          </button>
        )}
      </section>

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

      {stats.learned > 0 && !saved && (
        <>
          <h2>S’entraîner</h2>
          <button className="lesson-card" onClick={onPractice} aria-label={`Lancer une leçon${lessonsToday > 0 ? ` (${lessonsToday} aujourd’hui)` : ''}`}>
            <span className="emoji" aria-hidden>
              <Lottie name="star" size={38} />
            </span>
            <span style={{ flex: 1 }}>
              <b style={{ fontSize: 19 }}>Lancer une leçon</b>
              <div className="small" style={{ opacity: 0.92, fontWeight: 600 }}>
                {Math.min(LESSON_SIZE, stats.learned)} mots déjà appris, les plus fragiles d’abord. Autant de leçons que tu veux.
              </div>
            </span>
            {lessonsToday > 0 && (
              <span className="lesson-count" aria-label={`${lessonsToday} leçon${lessonsToday > 1 ? 's' : ''} aujourd’hui`}>
                <b>{lessonsToday}</b>
                <span>auj.</span>
              </span>
            )}
          </button>
          {reviewCount > 0 && (
            <p className="small muted" style={{ margin: '8px 4px 0' }}>
              Les mots à réviser aujourd’hui n’y sont pas : ils passent par tes révisions.
            </p>
          )}
        </>
      )}

      {reviewCount === 0 && !saved && stats.remaining > 0 && (
        <>
          <h2>Combien de nouveaux mots ?</h2>
          <div className="chips">
            {[5, 10, 20].map((n) => (
              <button key={n} className="chip" onClick={() => onLearn(n)}>
                {n} mots
              </button>
            ))}
            <button className="chip" onClick={() => onLearn(Infinity)}>
              Sans limite
            </button>
          </div>
        </>
      )}
      {reviewCount > 0 && !saved && (
        <p className="small muted" style={{ marginTop: 12 }}>
          Les révisions passent d’abord, en commençant par les mots qui te posent problème. Ensuite tu pourras apprendre de nouveaux mots.{' '}
          <button className="btn ghost small" style={{ marginTop: 8 }} onClick={() => onLearn(5)}>
            Apprendre quand même 5 mots
          </button>
        </p>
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
            <p className="small" style={{ marginTop: 0 }}>
              Ils reviennent chaque jour dans tes révisions, et tu dois les réussir 2 fois. Tu peux aussi les travailler maintenant.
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
      </div>

      <h2>Parler</h2>
      <button className="talk-card" onClick={onTalk}>
        <span className="emoji" aria-hidden>
          💬
        </span>
        <span>
          <b style={{ fontSize: 19 }}>Conversations</b>
          <div className="small" style={{ opacity: 0.92, fontWeight: 600 }}>Écoute une réplique et choisis ou dis la bonne réponse.</div>
        </span>
      </button>
    </div>
  )
}

/** Objectif quotidien indicatif (mots appris ou révisés), purement visuel. */
const DAILY_GOAL = 20

function DailyRing({ done, goal }: { done: number; goal: number }) {
  const r = 40
  const c = 2 * Math.PI * r
  const ratio = Math.min(1, done / goal)
  return (
    <div className={`ring${ratio >= 1 ? ' full' : ''}`} role="img" aria-label={`Aujourd’hui : ${done} mots travaillés sur un objectif de ${goal}`}>
      <svg viewBox="0 0 92 92">
        <circle className="track" cx="46" cy="46" r={r} fill="none" strokeWidth="9" />
        <circle className="fill" cx="46" cy="46" r={r} fill="none" strokeWidth="9" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - ratio)} />
      </svg>
      <div className="ring-label">
        <b>{ratio >= 1 ? '✓' : done}</b>
        <span>{ratio >= 1 ? 'objectif' : `/ ${goal} auj.`}</span>
      </div>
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
