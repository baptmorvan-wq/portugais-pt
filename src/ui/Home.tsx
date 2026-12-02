import { useEffect, useState } from 'react'
import { getCards, getStats, loadSession, type Stats } from '../data/repo'
import type { SessionState } from '../core/session'
import { useApp } from './context'
import { IconFlame } from './icons'

interface Props {
  onReview: () => void
  onLearn: (target: number) => void
  onResume: (s: SessionState) => void
  onTalk: () => void
}

export function Home({ onReview, onLearn, onResume, onTalk }: Props) {
  const { catalog } = useApp()
  const [stats, setStats] = useState<Stats | null>(null)
  const [saved, setSaved] = useState<SessionState | null>(null)
  const [unfinished, setUnfinished] = useState(0)

  useEffect(() => {
    getStats(catalog).then(setStats)
    loadSession().then((s) => setSaved(s && s.items.some((i) => !i.done) ? s : null))
    getCards().then((c) => setUnfinished([...c.values()].filter((x) => !x.learnedAt).length))
  }, [catalog])

  if (!stats) return <div className="page" aria-busy="true" />

  const reviewCount = stats.due + unfinished
  const maxBar = Math.max(1, ...stats.recent.map((d) => d.learned + d.reviewed))
  const hour = new Date().getHours()
  const hello = hour < 12 ? 'Bom dia' : hour < 20 ? 'Boa tarde' : 'Boa noite'

  return (
    <div className="page">
      <div className="row spread" style={{ marginTop: 4 }}>
        <div>
          <div className="muted small" style={{ fontWeight: 700 }}>
            {hello} !
          </div>
          <h1 style={{ margin: 0 }}>Fala</h1>
        </div>
        <span className="streak" aria-label={`Série de ${stats.streak} jour(s)`}>
          <IconFlame width={18} height={18} /> {stats.streak} j
        </span>
      </div>

      <section className="hero" style={{ marginTop: 16 }} aria-label="Ton vocabulaire">
        <div className="small" style={{ fontWeight: 700, opacity: 0.9 }}>
          Mots et expressions appris
        </div>
        <div className="big-number">{stats.learned}</div>
        <div className="small" style={{ opacity: 0.9 }}>
          {stats.today.learned > 0 ? `+${stats.today.learned} aujourd’hui · ` : ''}
          {stats.remaining} à découvrir
        </div>

        {saved ? (
          <button className="btn block" onClick={() => onResume(saved)}>
            Reprendre ma session
          </button>
        ) : reviewCount > 0 ? (
          <button className="btn block" onClick={onReview}>
            Réviser {reviewCount} mot{reviewCount > 1 ? 's' : ''}
          </button>
        ) : (
          <button className="btn block" onClick={() => onLearn(5)} disabled={stats.remaining === 0}>
            Apprendre de nouveaux mots
          </button>
        )}
      </section>

      <div className="stats">
        <div className="stat mint">
          <b>{stats.mastered}</b>
          <span>maîtrisés</span>
        </div>
        <div className="stat sun">
          <b>{stats.learning}</b>
          <span>en cours</span>
        </div>
        <div className="stat coral">
          <b>{stats.due}</b>
          <span>à réviser</span>
        </div>
      </div>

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
      </div>

      <h2>Parler</h2>
      <button className="card row" style={{ width: '100%', textAlign: 'left' }} onClick={onTalk}>
        <span style={{ fontSize: 32 }} aria-hidden>
          💬
        </span>
        <span>
          <b>Conversations</b>
          <div className="small muted">Écoute une réplique et choisis ou dis la bonne réponse.</div>
        </span>
      </button>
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
