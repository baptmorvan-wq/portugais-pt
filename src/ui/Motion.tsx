import { useEffect, useMemo, useState } from 'react'
import { useApp } from './context'

/*
 * Animations de récompense de Fala, dessinées pour l'app (aucun personnage ni dessin
 * repris d'une autre application) : le tram 28 sur la barre de progression, un carreau
 * d'azulejo qui se compose en fin de séance, des éclats de carreaux et des mots qui se
 * retournent comme des tuiles.
 * Règles : transform et opacity seulement (fluide sur iPhone), jamais bloquant,
 * et rien qui bouge si « Animations » est coupé ou si l'iPhone demande de réduire les animations.
 */

const reducedQuery = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

/** Vrai si on peut animer (réglage de l'app et préférence du système). */
export function useMotion() {
  const { settings } = useApp()
  return settings.animations && !reducedQuery()
}

/** Petit tram jaune (dessin original) qui roule en tête de la barre de progression. */
export function TramIcon({ size = 30 }: { size?: number }) {
  return (
    <svg className="tram-svg" width={size} height={size * 0.8} viewBox="0 0 40 32" aria-hidden>
      {/* perche */}
      <path d="M22 9 L30 1" stroke="var(--ink)" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="30.5" cy="1.5" r="1.4" fill="var(--ink)" />
      {/* caisse */}
      <rect x="3" y="8" width="34" height="18" rx="5" fill="var(--sun)" />
      <rect x="3" y="20" width="34" height="6" rx="3" fill="var(--sun-deep)" />
      <rect x="3" y="18" width="34" height="2.4" fill="#fff" opacity=".9" />
      {/* fenêtres */}
      <rect x="7" y="11" width="6" height="5.5" rx="1.6" fill="#cfe0ff" />
      <rect x="15" y="11" width="6" height="5.5" rx="1.6" fill="#cfe0ff" />
      <rect x="23" y="11" width="6" height="5.5" rx="1.6" fill="#cfe0ff" />
      <rect x="31" y="11" width="3.5" height="5.5" rx="1.4" fill="#cfe0ff" />
      {/* roues */}
      <circle cx="11" cy="27.5" r="3" fill="var(--ink)" />
      <circle cx="29" cy="27.5" r="3" fill="var(--ink)" />
      <text x="20" y="25" textAnchor="middle" fontSize="5" fontWeight="700" fill="var(--sun-ink)" fontFamily="var(--font)">
        28
      </text>
    </svg>
  )
}

/**
 * Carreau d'azulejo de fin de séance : le cadre se trace, les quatre quarts se posent,
 * la rosace tourne et se fixe. Version dorée pour une séance sans faute.
 */
export function AzulejoSeal({ perfect = false, size = 132 }: { perfect?: boolean; size?: number }) {
  const ink = perfect ? 'var(--sun-deep)' : 'var(--blue)'
  const soft = perfect ? 'var(--sun-soft)' : 'var(--blue-soft)'
  const accent = 'var(--sun)'
  const quarter = (rot: number, i: number) => (
    <g key={rot} transform={`rotate(${rot} 50 50)`}>
      {/* motif d'un quart : pétale en coin et arcs (le groupe intérieur s'anime, l'extérieur tourne) */}
      <g className="az-q" style={{ ['--i' as string]: i, transformOrigin: '22px 22px' }}>
        <path d="M10 10 Q30 12 34 34 Q12 30 10 10 Z" fill={ink} />
        <path d="M50 10 Q50 26 38 38" stroke={ink} strokeWidth="3" fill="none" strokeLinecap="round" />
        <circle cx="22" cy="22" r="3.2" fill={accent} />
      </g>
    </g>
  )
  return (
    <div className={`az-seal${perfect ? ' perfect' : ''}`} style={{ width: size, height: size }} aria-hidden>
      <svg viewBox="0 0 100 100" width={size} height={size}>
        <rect x="3" y="3" width="94" height="94" rx="10" fill={soft} />
        <rect className="az-frame" x="5" y="5" width="90" height="90" rx="9" fill="none" stroke={ink} strokeWidth="3.5" pathLength="100" />
        {[0, 90, 180, 270].map(quarter)}
        <g className="az-rose" style={{ transformOrigin: '50px 50px' }}>
          {[0, 45, 90, 135, 180, 225, 270, 315].map((r) => (
            <ellipse key={r} cx="50" cy="37" rx="4.2" ry="10" fill={r % 90 === 0 ? ink : accent} transform={`rotate(${r} 50 50)`} />
          ))}
          <circle cx="50" cy="50" r="6.5" fill="#fff" stroke={ink} strokeWidth="2.5" />
        </g>
      </svg>
      <span className="az-shine" />
    </div>
  )
}

/** Éclats de carreaux (une seule fois, en fin de séance) : petits losanges bleus, jaunes et blancs. */
export function TileBurst({ count = 18 }: { count?: number }) {
  const parts = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => {
        const a = (i / count) * Math.PI * 2 + Math.random() * 0.4
        const d = 120 + Math.random() * 80
        return {
          dx: `${Math.round(Math.cos(a) * d)}px`,
          dy: `${Math.round(Math.sin(a) * d * 0.8 - 20)}px`,
          rot: `${Math.round(90 + Math.random() * 270)}deg`,
          size: 7 + Math.round(Math.random() * 6),
          tone: ['blue', 'sun', 'white', 'blue', 'sun'][i % 5],
          delay: Math.round(Math.random() * 80),
        }
      }),
    [count],
  )
  return (
    <div className="tile-burst" aria-hidden>
      {parts.map((p, i) => (
        <i
          key={i}
          className={p.tone}
          style={{ width: p.size, height: p.size, animationDelay: `${p.delay}ms`, ['--dx' as string]: p.dx, ['--dy' as string]: p.dy, ['--rot' as string]: p.rot }}
        />
      ))}
    </div>
  )
}

/** Nombre qui défile de `from` à `to` (courbe qui ralentit à la fin). */
export function CountUp({ to, from = 0, ms = 900, delay = 0, suffix = '' }: { to: number; from?: number; ms?: number; delay?: number; suffix?: string }) {
  const motion = useMotion()
  const [v, setV] = useState(motion ? from : to)
  useEffect(() => {
    if (!motion || to === from) return setV(to)
    let raf = 0
    const t0 = performance.now() + delay
    const tick = (t: number) => {
      const k = Math.max(0, Math.min(1, (t - t0) / ms))
      setV(Math.round(from + (to - from) * (1 - Math.pow(1 - k, 3))))
      if (k < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [to, from, ms, delay, motion])
  return (
    <>
      {v}
      {suffix}
    </>
  )
}
