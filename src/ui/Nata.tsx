// Pastel de nata de Fala (la récompense), en relief : coupelle feuilletée cannelée, crème dorée bombée,
// taches caramélisées fondues (ce qui le rend reconnaissable). Vivant en continu : reflet qui passe,
// crème qui tremble un peu, vapeur quand il est assez grand.
import { useId } from 'react'

export function Nata({ size = 22, className = '' }: { size?: number; className?: string }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '')
  const id = (s: string) => `na${s}${uid}`
  const url = (s: string) => `url(#${id(s)})`
  const big = size >= 40
  const cup = 'M7 44C8 56 13 70 20 78c8 6 52 6 60 0 7-8 12-22 13-34Z'
  return (
    <svg className={`nata-art ${className}`} width={size} height={size} viewBox={big ? '0 0 100 100' : '3 12 94 82'} aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={id('cup')} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#a85a1c" />
          <stop offset="0.35" stopColor="#e3a04a" />
          <stop offset="0.6" stopColor="#d18736" />
          <stop offset="1" stopColor="#8f4813" />
        </linearGradient>
        <linearGradient id={id('rim')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f6cf86" />
          <stop offset="0.6" stopColor="#d9923f" />
          <stop offset="1" stopColor="#a65a1d" />
        </linearGradient>
        <radialGradient id={id('cream')} cx="46%" cy="40%" r="62%">
          <stop offset="0" stopColor="#fff2b0" />
          <stop offset="0.5" stopColor="#ffd25a" />
          <stop offset="1" stopColor="#e9a326" />
        </radialGradient>
        <radialGradient id={id('burn')}>
          <stop offset="0" stopColor="#2e1406" />
          <stop offset="0.45" stopColor="#5b2a0b" stopOpacity="0.95" />
          <stop offset="1" stopColor="#9a4f12" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={id('shine')} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#fff" stopOpacity="0" />
          <stop offset="0.5" stopColor="#fff" stopOpacity="0.75" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <radialGradient id={id('shadow')}>
          <stop offset="0" stopColor="#3a2410" stopOpacity="0.35" />
          <stop offset="1" stopColor="#3a2410" stopOpacity="0" />
        </radialGradient>
        <clipPath id={id('clip')}>
          <path d={cup} />
          <ellipse cx="50" cy="43" rx="44" ry="19" />
        </clipPath>
      </defs>
      <ellipse cx="50" cy="84" rx="40" ry="8" fill={url('shadow')} />
      <g className="na-bob">
        {/* coupelle cannelée */}
        <path d={cup} fill={url('cup')} />
        <g fill="none" stroke="#7a3a0e" strokeOpacity="0.45" strokeWidth={big ? 1.6 : 2.4} strokeLinecap="round">
          {[16, 27, 38.5, 50, 61.5, 73, 84].map((x) => (
            <path key={x} d={`M${x} ${52 + Math.abs(x - 50) * 0.08}L${50 + (x - 50) * 0.8} ${77}`} />
          ))}
        </g>
        {/* bord feuilleté */}
        <ellipse cx="50" cy="43" rx="44" ry="19" fill={url('rim')} />
        {big && (
          <g fill="none" stroke="#9c5316" strokeOpacity="0.55" strokeWidth="1.3" strokeLinecap="round">
            <path d="M12 46c6 7 18 11 30 12" />
            <path d="M60 58c12-1 22-5 28-12" />
            <path d="M14 38c4-5 10-8 18-10" />
            <path d="M70 28c8 2 13 5 16 9" />
          </g>
        )}
        {/* crème bombée */}
        <g className="na-cream">
          <ellipse cx="50" cy="42" rx="35" ry="14.5" fill={url('cream')} />
          <ellipse cx="50" cy="42" rx="35" ry="14.5" fill="none" stroke="#b86a1c" strokeOpacity="0.5" strokeWidth={big ? 1.4 : 2} />
          {/* taches caramélisées */}
          <ellipse cx="37" cy="40" rx="9" ry="5.2" fill={url('burn')} />
          <ellipse cx="57" cy="35" rx="7.5" ry="4" fill={url('burn')} />
          <ellipse cx="64" cy="45" rx="9.5" ry="5" fill={url('burn')} />
          <ellipse cx="46" cy="48" rx="6" ry="3.2" fill={url('burn')} />
          <ellipse cx="50" cy="40" rx="3.4" ry="2" fill={url('burn')} />
          {/* reflet brillant */}
          <ellipse cx="38" cy="34" rx="8" ry="2.6" fill="#fff" opacity="0.55" transform="rotate(-8 38 34)" />
        </g>
        {/* reflet qui passe */}
        <g clipPath={url('clip')}>
          <rect className="na-shine" x="-40" y="10" width="26" height="90" fill={url('shine')} transform="skewX(-20)" />
        </g>
      </g>
      {big && (
        <g className="na-steam" fill="none" stroke="#c9b9a6" strokeWidth="2.6" strokeLinecap="round">
          <path d="M40 22c-4-5 4-8 0-14" />
          <path d="M58 20c-4-5 4-8 0-14" />
        </g>
      )}
    </svg>
  )
}
