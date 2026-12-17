// Bilan de la semaine : les jours travaillés, les mots retenus, ceux qui résistent,
// et un conseil de Sardi. Peu de texte : des chiffres, des mots, une phrase.
import { useEffect, useState } from 'react'
import { getWeekly, markWeeklySeen, weeklyWaiting } from '../data/repo'
import { weekLabel, type Weekly } from '../core/weekly'
import { useApp } from './context'
import { Drawn } from './Drawn'
import { Flame } from './Flame'
import { Sardi } from './Sardi'
import { useSpeak } from './Audio'

const DAY_LETTERS = ['L', 'M', 'M', 'J', 'V', 'S', 'D']
/** Semaines qu'on peut remonter avec les flèches. */
const MAX_BACK = 12
const RETAINED_SHOWN = 8
const RESISTING_SHOWN = 5

const pct = (x: number) => `${Math.round(x * 100)} %`

interface Props {
  onBack: () => void
  onPractice: (ids: string[]) => void
  onLesson: () => void
  onSettings: () => void
}

export function WeeklyScreen({ onBack, onPractice, onLesson, onSettings }: Props) {
  const { catalog } = useApp()
  const [back, setBack] = useState(0)
  const [w, setW] = useState<Weekly | null>(null)
  const [allRetained, setAllRetained] = useState(false)
  const say = useSpeak()

  useEffect(() => {
    void markWeeklySeen()
  }, [])
  useEffect(() => {
    let live = true
    setAllRetained(false)
    getWeekly(catalog, back).then((x) => live && setW(x))
    return () => {
      live = false
    }
  }, [catalog, back])

  const delta = w && w.success !== null && w.prevSuccess !== null ? Math.round((w.success - w.prevSuccess) * 100) : null
  const retained = w ? (allRetained ? w.retained : w.retained.slice(0, RETAINED_SHOWN)) : []
  const action = w?.advice.action
  const resistingIds = w?.resisting.map((r) => r.id) ?? []

  return (
    <div className="page wk">
      <div className="row" style={{ gap: 10, alignItems: 'center' }}>
        <button className="icon-btn" onClick={onBack} aria-label="Retour à l’accueil">
          ‹
        </button>
        <h1 style={{ margin: 0 }}>Ta semaine</h1>
      </div>

      <div className="wk-nav">
        <button className="icon-btn" onClick={() => setBack((b) => Math.min(MAX_BACK, b + 1))} disabled={back >= MAX_BACK} aria-label="Semaine d’avant">
          ‹
        </button>
        <b>{w ? weekLabel(w.start, w.end) : ' '}</b>
        <button className="icon-btn" onClick={() => setBack((b) => Math.max(0, b - 1))} disabled={back === 0} aria-label="Semaine d’après">
          ›
        </button>
      </div>

      {!w ? (
        <div aria-busy="true" style={{ minHeight: 300 }} />
      ) : (
        <div key={w.start} className="wk-body">
          <div className="wk-days" role="img" aria-label={`${w.activeDays} jour${w.activeDays > 1 ? 's' : ''} sur 7 avec une leçon`}>
            {w.days.map((d, i) => (
              <div key={d.day} className={`wk-day${d.active ? ' on' : ''}`} style={{ animationDelay: `${i * 50}ms` }}>
                <span>{d.active ? <Flame size={22} /> : null}</span>
                <small>{DAY_LETTERS[i]}</small>
              </div>
            ))}
          </div>

          <div className="wk-kpis">
            <div className="wk-kpi sun">
              <b>{w.activeDays}/7</b>
              <span>jours</span>
            </div>
            <div className="wk-kpi blue">
              <b>+{w.newWords}</b>
              <span>nouveaux mots</span>
            </div>
            <div className="wk-kpi mint">
              <b>{w.success === null ? '–' : pct(w.success)}</b>
              <span>réussite</span>
              {delta !== null && delta !== 0 && <small className={delta > 0 ? 'up' : 'down'}>{`${delta > 0 ? '+' : ''}${delta} pts`}</small>}
            </div>
          </div>

          <section className="wk-sec retained" aria-label="Mots retenus">
            <div className="wk-head">
              <Drawn name="star" size={26} />
              <h2>Retenus</h2>
              <b className="wk-count">{w.retained.length}</b>
            </div>
            {w.retained.length === 0 ? (
              <p className="small muted">Aucun mot retrouvé un autre jour cette semaine.</p>
            ) : (
              <>
                <div className="wk-chips">
                  {retained.map((r, i) => (
                    <button key={r.id} className="wk-chip" style={{ animationDelay: `${Math.min(i, 10) * 40}ms` }} onClick={() => void say(r.pt)} aria-label={`${r.pt} : ${r.fr}`}>
                      <b lang="pt-PT">{r.pt}</b>
                      <span>{r.fr}</span>
                      {r.gap >= 3 && <em>{r.gap} j</em>}
                    </button>
                  ))}
                </div>
                {w.retained.length > RETAINED_SHOWN && (
                  <button className="btn ghost small" style={{ marginTop: 8 }} onClick={() => setAllRetained((v) => !v)}>
                    {allRetained ? 'Moins' : `Tout voir (${w.retained.length})`}
                  </button>
                )}
              </>
            )}
          </section>

          <section className="wk-sec resisting" aria-label="Mots qui résistent">
            <div className="wk-head">
              <Drawn name="bolt" size={26} />
              <h2>Résistent</h2>
              <b className="wk-count">{w.resisting.length}</b>
            </div>
            {w.resisting.length === 0 ? (
              <p className="small muted">Aucun mot ne t’a résisté.</p>
            ) : (
              <>
                <ul className="wk-list">
                  {w.resisting.slice(0, RESISTING_SHOWN).map((r) => (
                    <li key={r.id}>
                      <button className="wk-word" onClick={() => void say(r.pt)}>
                        <b lang="pt-PT">{r.pt}</b>
                        <span>{r.fr}</span>
                      </button>
                      <span className="wk-miss" aria-label={`${r.wrong} erreur${r.wrong > 1 ? 's' : ''} sur ${r.n}`}>
                        {Array.from({ length: Math.min(r.wrong, 5) }, (_, i) => (
                          <i key={i} />
                        ))}
                      </span>
                    </li>
                  ))}
                </ul>
                {back === 0 && (
                  <button className="btn coral block" style={{ marginTop: 10 }} onClick={() => onPractice(resistingIds)}>
                    Les retravailler
                  </button>
                )}
              </>
            )}
          </section>

          <div className="wk-advice">
            <Sardi size={76} says={w.advice.text} />
            <div className="wk-bubble">
              <p>{w.advice.text}</p>
              {back === 0 && action === 'lesson' && (
                <button className="btn small" onClick={onLesson}>
                  Leçon du jour
                </button>
              )}
              {back === 0 && action === 'settings' && (
                <button className="btn ghost small" onClick={onSettings}>
                  Nouveaux mots par jour
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

/** Carte de l'accueil : le bilan de la semaine attend d'être ouvert (du dimanche au mercredi). */
export function WeeklyHomeCard({ onOpen }: { onOpen: () => void }) {
  const [show, setShow] = useState(false)
  useEffect(() => {
    weeklyWaiting().then(setShow)
  }, [])
  if (!show) return null
  return (
    <button className="wk-home" onClick={onOpen}>
      <Sardi size={56} bubbles={false} />
      <span>
        <b>Ton bilan de la semaine</b>
        <small>Mots retenus, mots qui résistent</small>
      </span>
      <span className="wk-go" aria-hidden>
        ›
      </span>
    </button>
  )
}
