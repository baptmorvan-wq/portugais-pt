import { useEffect, useState } from 'react'
import { haptic, sfx } from '../platform/feedback'
import { useApp } from './context'
import { Drawn } from './Drawn'
import { useMotion } from './Motion'

/*
 * « Série prolongée » : écran plein, montré après la première leçon du jour.
 * Inspiré du moment « streak » de Duolingo (la flamme s'allume, le compteur passe au jour
 * suivant, le jour coché dans la semaine), mais avec les dessins encrés de Fala.
 *
 * Minutage (le son public/sfx/streak.mp3 et la vibration « streak » y sont calés) :
 *   0 → 0,7 s   la flamme éteinte se ramasse, le souffle monte, la vibration accélère ;
 *   0,7 s       la flamme s'allume (étincelle, coup franc + grondement doux) ;
 *   0,82 s      le chiffre roule au jour suivant (petite tape) ;
 *   1,05 s      le jour d'aujourd'hui se coche dans la semaine (petite tape) ;
 *   ensuite     la flamme reste vivante, des braises montent en continu.
 */

const DAYS = ['L', 'M', 'M', 'J', 'V', 'S', 'D']

export function StreakCelebration({
  streak,
  week,
  onMore,
  onExit,
}: {
  streak: number
  /** Lundi → dimanche : jours où la série a tenu (aujourd'hui compris). */
  week: boolean[]
  onMore: () => void
  onExit: () => void
}) {
  const { settings } = useApp()
  const motion = useMotion()
  const [lit, setLit] = useState(!motion)
  const today = (new Date().getDay() + 6) % 7
  useEffect(() => {
    if (settings.sound) sfx.streak()
    if (settings.haptics) haptic('streak')
    if (!motion) return
    const t = setTimeout(() => setLit(true), 700)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const before = Math.max(0, streak - 1)
  return (
    <div className={`streak-up${motion ? '' : ' still'}${lit ? ' lit' : ''}`} role="dialog" aria-modal="true" aria-label={`Série de ${streak} jour${streak > 1 ? 's' : ''}`}>
      <div className="su-stage" aria-hidden>
        <span className="su-halo" />
        <span className="su-burst" />
        <span className="su-embers">
          {Array.from({ length: 7 }, (_, i) => (
            <i key={i} style={{ ['--i' as string]: i }} />
          ))}
        </span>
        <span className="su-flame">
          <Drawn name="flame" size={150} className="off su-off" />
          <Drawn name="flame" size={150} className="su-on" />
        </span>
      </div>
      <div className="su-count" aria-hidden>
        <span className="su-roll">
          <span className="su-old">{before}</span>
          <span className="su-new">{streak}</span>
        </span>
      </div>
      <div className="su-label">{streak > 1 ? 'jours de série' : 'jour de série'}</div>
      <div className="su-week" aria-label="Cette semaine">
        {DAYS.map((d, i) => {
          const done = week[i] || i === today
          const cls = i === today ? 'today' : done ? 'done' : i < today ? 'missed' : 'later'
          return (
            <div key={i} className={`su-day ${cls}`}>
              <span className="su-dl">{d}</span>
              <span className="su-dot">
                {done && (
                  <svg viewBox="0 0 24 24" aria-hidden>
                    <path d="M6.2 12.6 C7.6 13.9 9 15.3 10.3 16.9 C12.6 13.1 15.1 9.9 18 7.2" />
                  </svg>
                )}
              </span>
            </div>
          )
        })}
      </div>
      <p className="su-next">{streak > 1 ? `À demain pour le jour ${streak + 1} !` : 'Ta série commence. À demain !'}</p>
      <div className="su-actions">
        <button className="btn block cta" onClick={onMore}>
          Encore une leçon
        </button>
        <button className="btn ghost block" onClick={onExit}>
          Retour à l’accueil
        </button>
      </div>
    </div>
  )
}
