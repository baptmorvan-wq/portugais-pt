// Grande bannière du soir (à partir de 22 h, leçon du jour pas faite), comme celle de Duolingo :
// Sardi fâchée, la série en jeu et le compte à rebours jusqu'à minuit.
import { useEffect, useState } from 'react'
import { lastChanceLeft } from '../core/notifications'
import { Sardi } from './Sardi'
import { Drawn } from './Drawn'

function clock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  return `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
}

export function useLastChance(lessonDone: boolean): number | null {
  const [left, setLeft] = useState(() => lastChanceLeft(new Date(), lessonDone))
  useEffect(() => {
    const tick = () => setLeft(lastChanceLeft(new Date(), lessonDone))
    tick()
    const t = setInterval(tick, 1000)
    return () => clearInterval(t)
  }, [lessonDone])
  return left
}

export function LastChanceBanner({ left, streak, onLesson }: { left: number; streak: number; onLesson: () => void }) {
  return (
    <section className="last-chance" role="alert" aria-label="Dernière chance pour la leçon du jour">
      <div className="lc-text">
        <div className="lc-streak">
          <span className="lc-flame">
            <Drawn name="flame" size={22} className="off" />
            <i aria-hidden>!</i>
          </span>
          {streak}
        </div>
        <div className="lc-clock" aria-label={`Il reste ${clock(left)} avant minuit`}>
          {clock(left)}
        </div>
        <div className="lc-msg">{streak > 0 ? 'Dernière chance pour ta série !' : 'Dernière chance pour ta leçon !'}</div>
        <button className="btn lc-btn" onClick={onLesson}>
          {streak > 0 ? 'Sauver ma série' : 'Faire ma leçon'}
        </button>
      </div>
      <div className="lc-sardi" aria-hidden>
        <Sardi size={150} mood="angry" bubbles={false} />
      </div>
    </section>
  )
}
