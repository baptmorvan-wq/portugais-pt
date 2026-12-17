// Sardi, la sardine de Fala : mascotte et tutrice IA (ancien « Robô »).
// Dessin à l'encre, trait irrégulier comme fait main ; le trait « vibre » légèrement
// (technique du line boil des dessins animés) et Sardi nage en continu en faisant des bulles.
import { useEffect, useId, useState } from 'react'

/** `angry` : Sardi fâchée (sourcils froncés, œil rouge), pour la dernière chance du soir. */
export type SardiMood = 'idle' | 'think' | 'angry'

/** Durée pendant laquelle Sardi « parle » après un nouveau texte (selon sa longueur). */
const talkMs = (t: string) => Math.max(1600, Math.min(4200, t.length * 38))

function useReducedMotion() {
  const [r, setR] = useState(() => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches)
  useEffect(() => {
    if (typeof matchMedia !== 'function') return
    const m = matchMedia('(prefers-reduced-motion: reduce)')
    const f = () => setR(m.matches)
    m.addEventListener?.('change', f)
    return () => m.removeEventListener?.('change', f)
  }, [])
  return r
}

const INK = '#1b2440'

/**
 * Sardi dessinée en SVG. `size` en pixels (carré). En petit (< 40 px), trait plus épais
 * et moins de détails pour rester lisible.
 */
export function Sardi({
  size = 64,
  mood = 'idle',
  bubbles = true,
  className = '',
  says,
  talk = false,
}: {
  size?: number
  mood?: SardiMood
  bubbles?: boolean
  className?: string
  /** Texte que Sardi est en train de dire : à chaque nouveau texte, elle parle (bouche, ondes, petits bonds). */
  says?: string | null
  /** Sardi parle tant que c'est vrai (ex. lecture à voix haute). */
  talk?: boolean
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '')
  const reduced = useReducedMotion()
  const [timed, setTimed] = useState(false)
  const talking = (talk || timed) && !reduced
  useEffect(() => {
    if (!says) return
    setTimed(true)
    const t = setTimeout(() => setTimed(false), talkMs(says))
    return () => clearTimeout(t)
  }, [says])
  const small = size < 40
  const w = small ? 4.4 : size < 80 ? 3 : 2.4
  const boil = `sb${uid}`
  const clip = `sc${uid}`
  const eyeClip = `se${uid}`
  const angry = mood === 'angry'
  const ink = { stroke: INK, strokeWidth: w, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }

  return (
    <svg className={`sardi ${mood}${talking && mood !== 'angry' ? ' talking' : ''} ${className}`} width={size} height={size} viewBox="0 0 100 100" aria-hidden="true" focusable="false">
      <defs>
        <filter id={boil} x="-15%" y="-15%" width="130%" height="130%">
          <feTurbulence type="fractalNoise" baseFrequency="0.045" numOctaves={2} seed={2} result="n">
            {!reduced && <animate attributeName="seed" values="2;5;9;5" dur="0.9s" calcMode="discrete" repeatCount="indefinite" />}
          </feTurbulence>
          <feDisplacementMap in="SourceGraphic" in2="n" scale={small ? 2.2 : 1.8} xChannelSelector="R" yChannelSelector="G" />
        </filter>
        <clipPath id={clip}>
          <path d="M9 61C10.5 49 27 39.5 48 39c15-.4 26 7.5 32.5 17C74 66 61 72.3 46 72.2 27.5 72 9.8 69.4 9 61Z" />
        </clipPath>
        <clipPath id={eyeClip}>
          <path d="M19.8 46.3c3.8-.2 6.8 2.8 6.7 6.6-.1 3.7-3 6.5-6.8 6.4-3.7-.1-6.5-3-6.4-6.7.1-3.6 2.9-6.2 6.5-6.3Z" />
        </clipPath>
      </defs>

      {bubbles && (
        <g className="sardi-bubbles" filter={`url(#${boil})`} fill="none" stroke="var(--sardi-bubble, #6f93e8)" strokeWidth={small ? 3.6 : 2.4}>
          <circle className="b b1" cx="12" cy="44" r={small ? 5.2 : 4.2} />
          <circle className="b b2" cx="17" cy="46" r={small ? 3.6 : 2.8} />
          <circle className="b b3" cx="9" cy="47" r={small ? 4.2 : 3.4} />
        </g>
      )}

      {talking && !small && (
        <g className="sardi-voice" fill="none" stroke="var(--sardi-bubble, #6f93e8)" strokeWidth="2.4" strokeLinecap="round">
          <path className="v v1" d="M4.5 58.5c-1.6 1.8-1.6 4.4 0 6.2" />
          <path className="v v2" d="M0 55.6c-2.8 3.4-2.8 8.6 0 12" />
        </g>
      )}

      <g className="sardi-swim">
        <g filter={`url(#${boil})`}>
          {/* queue (pivote sur l'attache) */}
          <path className="sardi-tail" d="M77.5 57.2C83.5 51 88.6 44.4 96.2 41c-2.6 7.8-3.9 12-3.4 16.3.4 4.3 1.6 8.5 4.1 15.6C89.2 69.8 83.6 64 77.5 57.2Z" fill="#1436a8" {...ink} />
          {/* nageoire du dos */}
          <path d="M43.5 40.6c2.6-6.4 9-9.6 16.8-7.4-2.9 2.1-4 5-3.4 8.1" fill="#ffc21a" {...ink} />
          {/* corps */}
          <g clipPath={`url(#${clip})`}>
            <rect x="0" y="30" width="100" height="50" fill="#1f4fe0" />
            <path d="M0 33h100v13.5C80 44 62 43.6 44 45.2 25 46.8 12 47.6 0 46Z" fill="#1436a8" />
            <path d="M0 61.5C22 58.6 47 57.4 64 57.7c12 .2 22 1 36 2.4V80H0Z" fill="#fff8e8" />
            <path d="M8 58.4c20-3 44-4.5 62-3.8 8 .3 14 .9 22 1.8" fill="none" stroke="#9db6ff" strokeWidth={small ? 3.4 : 2.6} strokeLinecap="round" />
            {!small && (
              <g fill={INK} opacity=".85">
                <circle cx="47" cy="50.2" r="1.5" />
                <circle cx="53.6" cy="49.4" r="1.3" />
                <circle cx="60" cy="50" r="1.4" />
                <circle cx="66.4" cy="51.4" r="1.1" />
              </g>
            )}
          </g>
          <path d="M9 61C10.5 49 27 39.5 48 39c15-.4 26 7.5 32.5 17C74 66 61 72.3 46 72.2 27.5 72 9.8 69.4 9 61Z" fill="none" {...ink} />
          {/* ouïe */}
          <path d="M31.4 46.2c-3.4 5.8-3.7 13.8.2 21" fill="none" {...ink} strokeWidth={w * 0.85} />
          {/* nageoire de côté */}
          <path className="sardi-fin" d="M34 62.6c3.6 4.8 7.4 7.9 13.4 8.3-1.4-4.4-5.6-7.8-13.4-8.3Z" fill="#ffc21a" {...ink} strokeWidth={w * 0.85} />
          {/* joue, œil, bouche */}
          <ellipse cx="22.4" cy="62.4" rx="3.6" ry="2.2" fill="#ff6a3d" opacity={angry ? 0.9 : 0.55} />
          {angry ? (
            <g className="sardi-eye angry">
              <path d="M19.8 46.3c3.8-.2 6.8 2.8 6.7 6.6-.1 3.7-3 6.5-6.8 6.4-3.7-.1-6.5-3-6.4-6.7.1-3.6 2.9-6.2 6.5-6.3Z" fill="#fff" {...ink} strokeWidth={w * 0.8} />
              <circle cx="19.2" cy="54.4" r={small ? 3.4 : 3.1} fill="#e0322b" />
              <circle cx="19.2" cy="54.4" r="1.5" fill={INK} />
              {/* paupière tombante : le haut de l'œil est caché, en biais vers l'avant */}
              <path d="M11.8 44.2h16.6v5.6L12.6 52.2Z" fill="#1436a8" clipPath={`url(#${eyeClip})`} />
              {/* sourcil froncé, plus bas vers l'avant */}
              <path d="M12.4 52.2 27.6 46.6" fill="none" {...ink} strokeWidth={w * 1.35} />
            </g>
          ) : (
            <g className="sardi-eye">
              <path d="M19.8 46.3c3.8-.2 6.8 2.8 6.7 6.6-.1 3.7-3 6.5-6.8 6.4-3.7-.1-6.5-3-6.4-6.7.1-3.6 2.9-6.2 6.5-6.3Z" fill="#fff" {...ink} strokeWidth={w * 0.8} />
              <circle cx="19" cy="53.6" r={small ? 3.3 : 3} fill={INK} />
              <circle cx="20.2" cy="51.9" r="1.1" fill="#fff" />
            </g>
          )}
          {angry ? (
            <path d="M10.4 65.2c2.2-2.4 5-2.8 7.8-1.2" fill="none" {...ink} strokeWidth={w * 0.85} />
          ) : talking ? (
            <g className="sardi-mouth">
              <path d="M9.6 61.4c2.6-1 6.4-1 8.8.6-.6 3.2-2.8 5.2-5.2 5.1-2.3-.1-3.8-2.4-3.6-5.7Z" fill="#7a1f2b" {...ink} strokeWidth={w * 0.75} />
              <path d="M11.4 65.2c1.4-1.1 3.4-1.1 4.8 0-.9 1-3.6 1.1-4.8 0Z" fill="#ff7a8a" />
            </g>
          ) : (
            <path d="M10.6 62.2c1.9 2.2 4.6 2.9 7.4 1.3" fill="none" {...ink} strokeWidth={w * 0.85} />
          )}
        </g>
      </g>
    </svg>
  )
}
