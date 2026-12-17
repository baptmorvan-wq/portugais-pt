// Flamme de série de Fala : vraie flamme en dégradés (plus le dessin plat au trait épais).
// Trois langues de feu superposées changent de forme en continu (morphing SVG, chacune à son rythme),
// deux petites flammèches lèchent la base, une lueur respire derrière. Éteinte : braise grise qui fume.
import { useId } from 'react'
import { useMotion } from './Motion'

type Shape = { h: number; w: number; lean: number; curl: number }

/** Langue de feu : goutte effilée, pointe qui se tord. Toujours la même structure de commandes (morphing possible). */
function tongue(cx: number, by: number, { h, w, lean, curl }: Shape): string {
  const tx = cx + lean
  const ty = by - h
  const mid = by - h * 0.4
  const lx = cx - w / 2 + lean * 0.35
  const rx = cx + w / 2 + lean * 0.35
  const f = (n: number) => n.toFixed(2)
  return (
    `M${f(tx)} ${f(ty)}` +
    `C${f(tx - w * 0.1 - curl)} ${f(ty + h * 0.24)} ${f(lx + w * 0.02)} ${f(mid - h * 0.2)} ${f(lx)} ${f(mid)}` +
    `C${f(lx - w * 0.02)} ${f(mid + h * 0.24)} ${f(cx - w * 0.36)} ${f(by)} ${f(cx)} ${f(by)}` +
    `C${f(cx + w * 0.36)} ${f(by)} ${f(rx + w * 0.02)} ${f(mid + h * 0.24)} ${f(rx)} ${f(mid)}` +
    `C${f(rx - w * 0.02)} ${f(mid - h * 0.2)} ${f(tx + w * 0.16 - curl)} ${f(ty + h * 0.26)} ${f(tx)} ${f(ty)}Z`
  )
}

const frames = (cx: number, by: number, shapes: Shape[]) => [...shapes, shapes[0]].map((s) => tongue(cx, by, s)).join(';')

// Formes clés (viewBox 100 × 100, base à y = 92).
const OUTER: Shape[] = [
  { h: 84, w: 66, lean: 2, curl: 9 },
  { h: 90, w: 62, lean: -6, curl: -6 },
  { h: 80, w: 68, lean: 5, curl: 11 },
  { h: 92, w: 60, lean: 8, curl: 4 },
  { h: 83, w: 66, lean: -3, curl: -9 },
]
const MIDDLE: Shape[] = [
  { h: 60, w: 48, lean: 3, curl: 6 },
  { h: 66, w: 44, lean: -5, curl: -6 },
  { h: 56, w: 50, lean: 6, curl: 8 },
  { h: 63, w: 45, lean: -2, curl: -3 },
]
const CORE: Shape[] = [
  { h: 36, w: 28, lean: 0, curl: 3 },
  { h: 41, w: 25, lean: -3, curl: -3 },
  { h: 33, w: 29, lean: 2, curl: 4 },
]
const LICK_L: Shape[] = [
  { h: 46, w: 22, lean: -12, curl: -6 },
  { h: 56, w: 20, lean: -17, curl: -9 },
  { h: 38, w: 22, lean: -8, curl: -3 },
]
const LICK_R: Shape[] = [
  { h: 40, w: 20, lean: 11, curl: 6 },
  { h: 32, w: 21, lean: 7, curl: 3 },
  { h: 50, w: 19, lean: 15, curl: 9 },
]

function Morph({ shapes, cx, by, dur, on }: { shapes: Shape[]; cx: number; by: number; dur: number; on: boolean }) {
  if (!on) return null
  const n = shapes.length
  return (
    <animate
      attributeName="d"
      dur={`${dur}s`}
      repeatCount="indefinite"
      values={frames(cx, by, shapes)}
      keyTimes={Array.from({ length: n + 1 }, (_, i) => (i / n).toFixed(3)).join(';')}
      calcMode="spline"
      keySplines={Array.from({ length: n }, () => '0.45 0 0.55 1').join(';')}
    />
  )
}

/**
 * Flamme de la série. `off` : flamme éteinte (pas encore de leçon aujourd'hui).
 * En petit (< 40 px) : moins de détails, mais toujours vivante.
 */
export function Flame({ size = 28, off = false, className = '' }: { size?: number; off?: boolean; className?: string }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '')
  const motion = useMotion()
  const small = size < 40
  const id = (s: string) => `fl${s}${uid}`
  const url = (s: string) => `url(#${id(s)})`

  if (off) {
    return (
      <svg className={`flame-art off ${className}`} width={size} height={size} viewBox="0 0 100 100" aria-hidden="true" focusable="false">
        <defs>
          <linearGradient id={id('go')} x1="0" y1="1" x2="0" y2="0">
            <stop offset="0" stopColor="#9a948f" />
            <stop offset="1" stopColor="#cdc8c2" />
          </linearGradient>
          <linearGradient id={id('gi')} x1="0" y1="1" x2="0" y2="0">
            <stop offset="0" stopColor="#6d6864" />
            <stop offset="1" stopColor="#a9a39d" />
          </linearGradient>
          <radialGradient id={id('em')} cx="50%" cy="100%" r="60%">
            <stop offset="0" stopColor="#ff7a3d" stopOpacity="0.75" />
            <stop offset="1" stopColor="#ff7a3d" stopOpacity="0" />
          </radialGradient>
        </defs>
        {!small && (
          <g className="fl-smoke">
            <path d="M55 22c-6-6 4-10-1-17" fill="none" stroke="#b9b3ad" strokeWidth="3.4" strokeLinecap="round" />
          </g>
        )}
        <g className="fl-breathe">
          <path d={tongue(30, 90, LICK_L[0])} fill={url('go')} />
          <path d={tongue(70, 90, LICK_R[0])} fill={url('go')} />
          <path d={tongue(50, 94, OUTER[0])} fill={url('go')} />
          <path d={tongue(50, 93, MIDDLE[0])} fill={url('gi')} opacity="0.55" />
          <path d={tongue(50, 92, CORE[0])} fill="#e9e4de" opacity="0.5" />
          <ellipse className="fl-ember" cx="50" cy="88" rx="16" ry="6" fill={url('em')} />
        </g>
      </svg>
    )
  }

  return (
    <svg className={`flame-art on ${className}`} width={size} height={size} viewBox="0 0 100 100" aria-hidden="true" focusable="false">
      <defs>
        <radialGradient id={id('glow')} cx="50%" cy="62%" r="50%">
          <stop offset="0" stopColor="#ffb02e" stopOpacity="0.65" />
          <stop offset="0.6" stopColor="#ff6a2a" stopOpacity="0.18" />
          <stop offset="1" stopColor="#ff6a2a" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={id('o')} x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#e8361c" />
          <stop offset="0.55" stopColor="#ff5a24" />
          <stop offset="1" stopColor="#ff8a3a" />
        </linearGradient>
        <linearGradient id={id('m')} x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#ff8a1e" />
          <stop offset="1" stopColor="#ffb12e" />
        </linearGradient>
        <radialGradient id={id('c')} cx="50%" cy="78%" r="70%">
          <stop offset="0" stopColor="#fffbe8" />
          <stop offset="0.45" stopColor="#fff1a6" />
          <stop offset="1" stopColor="#ffd23f" />
        </radialGradient>
        <linearGradient id={id('sheen')} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#fff" stopOpacity="0" />
          <stop offset="0.5" stopColor="#fff" stopOpacity="0.4" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <circle className="fl-glow" cx="50" cy="62" r="50" fill={url('glow')} />
      <g className="fl-sway">
        {(
          <>
            <path d={tongue(30, 90, LICK_L[0])} fill={url('o')} opacity="0.9">
              <Morph shapes={LICK_L} cx={30} by={90} dur={0.9} on={motion} />
            </path>
            <path d={tongue(70, 90, LICK_R[0])} fill={url('o')} opacity="0.9">
              <Morph shapes={LICK_R} cx={70} by={90} dur={1.05} on={motion} />
            </path>
          </>
        )}
        <path d={tongue(50, 94, OUTER[0])} fill={url('o')}>
          <Morph shapes={OUTER} cx={50} by={94} dur={1.6} on={motion} />
        </path>
        <path d={tongue(50, 93, MIDDLE[0])} fill={url('m')}>
          <Morph shapes={MIDDLE} cx={50} by={93} dur={1.15} on={motion} />
        </path>
        <path d={tongue(50, 92, CORE[0])} fill={url('c')}>
          <Morph shapes={CORE} cx={50} by={92} dur={0.8} on={motion} />
        </path>
        {/* reflet qui glisse sur le flanc gauche */}
        {!small && <path className="fl-sheen" d="M30 74c-2-14 6-30 14-42-3 14-4 30 2 44-6 2-12 1-16-2Z" fill={url('sheen')} />}
      </g>
      {!small && (
        <g className="fl-sparks">
          <circle cx="40" cy="30" r="1.8" fill="#ffd23f" />
          <circle cx="60" cy="24" r="1.4" fill="#ff8a3a" />
          <circle cx="52" cy="14" r="1.2" fill="#ffd23f" />
        </g>
      )}
    </svg>
  )
}
