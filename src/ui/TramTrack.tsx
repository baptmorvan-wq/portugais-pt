/**
 * Barre de progression des leçons : un tram 28 en relief qui roule sur de vrais rails jusqu'à une gare lisboète.
 *
 * Dessin en perspective cavalière (on voit le flanc, l'avant et le toit) : chaque volume est décrit en 3D
 * (x = longueur, y = hauteur, z = profondeur) puis projeté. Ombres et reflets par dégradés, traits fins et nets.
 * La voie prend toute la largeur de l'écran et ne change jamais de taille pendant la leçon.
 */

type V3 = [number, number, number]

// Projection cavalière : ce qui est au fond part vers la droite et vers le haut.
const KX = 0.62
const KY = 0.5
function proj(o: [number, number], [x, y, z]: V3): string {
  return `${(o[0] + x + z * KX).toFixed(2)},${(o[1] - y - z * KY).toFixed(2)}`
}
function poly(o: [number, number], pts: V3[]): string {
  return pts.map((p) => proj(o, p)).join(' ')
}

/* ------------------------------ Le tram ------------------------------ */
// Caisse : longueur 64, hauteur 28 (bas de caisse à y = 5), profondeur 15. Origine au sol, à l'arrière, côté visible.
const T: [number, number] = [6, 58]
const TL = 64
const TD = 15
const Y0 = 5 // bas de caisse
const YB = 15 // haut de la partie jaune basse / bas des vitres
const YW = 27 // haut des vitres
const YT = 31 // haut de caisse
const YR = 34 // haut du toit

function sideRect(x1: number, y1: number, x2: number, y2: number): string {
  return poly(T, [[x1, y1, 0], [x2, y1, 0], [x2, y2, 0], [x1, y2, 0]])
}
function frontRect(z1: number, y1: number, z2: number, y2: number, x = TL): string {
  return poly(T, [[x, y1, z1], [x, y1, z2], [x, y2, z2], [x, y2, z1]])
}

const tramWindows = [6, 16.5, 27, 37.5, 48]

export function Tram3D({ glow }: { glow?: boolean }) {
  const wheel = (x: number) => {
    const [cx, cy] = proj(T, [x, 3.2, 0]).split(',').map(Number)
    return (
      <g key={x}>
        <circle cx={cx} cy={cy} r={3.6} fill="url(#tr-wheel)" stroke="#1b2033" strokeWidth={0.7} />
        <g className="tram3d-wheel" style={{ transformOrigin: `${cx}px ${cy}px` }}>
          <path d={`M${cx - 2.6},${cy} L${cx + 2.6},${cy} M${cx},${cy - 2.6} L${cx},${cy + 2.6}`} stroke="#8d94a6" strokeWidth={0.55} strokeLinecap="round" />
        </g>
        <circle cx={cx} cy={cy} r={1.2} fill="#c9ced8" />
      </g>
    )
  }
  // Perche : du toit jusqu'au fil (dont le haut de la roulette affleure le haut du dessin).
  const base = proj(T, [22.5, YR + 1.6, 7.5]).split(',').map(Number)
  const tip = [11, -1.2]
  const len = Math.hypot(tip[0] - base[0], tip[1] - base[1])
  const ux = (tip[0] - base[0]) / len
  const uy = (tip[1] - base[1]) / len
  const nx = -uy
  const ny = ux
  const ra = [base[0] + ux * len * 0.82, base[1] + uy * len * 0.82]
  const rb = proj(T, [0.6, YT - 6, 0]).split(',').map(Number)
  const rope = { a: ra, b: rb, c: [(ra[0] + rb[0]) / 2 - 3, Math.max(ra[1], rb[1]) + 2] }
  return (
    <svg className="tram3d" viewBox="0 -4 92 68" width={84} height={62} aria-hidden>
      <defs>
        <linearGradient id="tr-side" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffd84a" />
          <stop offset="0.55" stopColor="#f6bd12" />
          <stop offset="1" stopColor="#d99a00" />
        </linearGradient>
        <linearGradient id="tr-front" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#e9a800" />
          <stop offset="1" stopColor="#c98a00" />
        </linearGradient>
        <linearGradient id="tr-cream" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fffaf0" />
          <stop offset="1" stopColor="#efe4cc" />
        </linearGradient>
        <linearGradient id="tr-roof" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#d9dde4" />
          <stop offset="1" stopColor="#f6f7f9" />
        </linearGradient>
        <linearGradient id="tr-glass" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#bfe3f7" />
          <stop offset="0.45" stopColor="#6aa6cf" />
          <stop offset="1" stopColor="#2f5f88" />
        </linearGradient>
        <radialGradient id="tr-wheel">
          <stop offset="0" stopColor="#5a6172" />
          <stop offset="1" stopColor="#23283a" />
        </radialGradient>
        <radialGradient id="tr-spark">
          <stop offset="0" stopColor="rgba(255,255,255,0.95)" />
          <stop offset="0.35" stopColor="rgba(150,215,255,0.8)" />
          <stop offset="1" stopColor="rgba(90,170,255,0)" />
        </radialGradient>
        <radialGradient id="tr-halo">
          <stop offset="0" stopColor="rgba(255,246,190,0.95)" />
          <stop offset="1" stopColor="rgba(255,230,140,0)" />
        </radialGradient>
        <linearGradient id="tr-glint" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="rgba(255,255,255,0)" />
          <stop offset="0.5" stopColor="rgba(255,255,255,0.85)" />
          <stop offset="1" stopColor="rgba(255,255,255,0)" />
        </linearGradient>
        <clipPath id="tr-glass-clip">
          {tramWindows.map((x) => (
            <polygon key={x} points={sideRect(x, YB + 2.6, x + 8.2, YW)} />
          ))}
        </clipPath>
        <radialGradient id="tr-shadow">
          <stop offset="0" stopColor="rgba(20,24,40,0.38)" />
          <stop offset="1" stopColor="rgba(20,24,40,0)" />
        </radialGradient>
      </defs>
      {/* Ombre portée sur la voie */}
      <ellipse cx="48" cy="56.5" rx="44" ry="5" fill="url(#tr-shadow)" />

      {/* Bogies sous la caisse */}
      <polygon points={poly(T, [[5, 1.5, 3], [59, 1.5, 3], [59, Y0, 3], [5, Y0, 3]])} fill="#2b3042" />
      {[10, 18, 46, 54].map(wheel)}

      {/* Toit (vu du dessus) + lanterneau */}
      <polygon points={poly(T, [[0, YT, 0], [TL, YT, 0], [TL, YT, TD], [0, YT, TD]])} fill="url(#tr-roof)" stroke="#8b93a3" strokeWidth={0.5} />
      <polygon points={poly(T, [[3, YT, 0], [TL - 3, YT, 0], [TL - 5, YR, 3], [5, YR, 3]])} fill="#e6e9ee" stroke="#8b93a3" strokeWidth={0.4} />
      <polygon points={poly(T, [[5, YR, 3], [TL - 5, YR, 3], [TL - 5, YR, TD - 3], [5, YR, TD - 3]])} fill="#fbfcfd" stroke="#8b93a3" strokeWidth={0.4} />
      <polygon points={poly(T, [[TL - 3, YT, 0], [TL, YT, 0], [TL, YT, TD], [TL - 5, YR, TD - 3], [TL - 5, YR, 3]])} fill="#cfd4dc" stroke="#8b93a3" strokeWidth={0.4} />

      {/* Perche : embase et ressorts sur le toit, perche effilée, roulette qui frotte sur le fil, corde de rappel */}
      <polygon points={poly(T, [[19.5, YR, 5.5], [25.5, YR, 5.5], [25.5, YR, 9.5], [19.5, YR, 9.5]])} fill="#4a5063" />
      <polygon points={poly(T, [[19.5, YR - 0.01, 5.5], [25.5, YR - 0.01, 5.5], [25.5, YR + 1.6, 5.5], [19.5, YR + 1.6, 5.5]])} fill="#2b3042" />
      <polygon points={poly(T, [[19.5, YR + 1.6, 5.5], [25.5, YR + 1.6, 5.5], [25.5, YR + 1.6, 9.5], [19.5, YR + 1.6, 9.5]])} fill="#5d6477" />
      <path d={`M${rope.a[0]},${rope.a[1]} Q${rope.c[0]},${rope.c[1]} ${rope.b[0]},${rope.b[1]}`} fill="none" stroke="#8a7a5c" strokeWidth={0.35} />
      <polygon points={`${base[0] - 0.75 * nx},${base[1] - 0.75 * ny} ${base[0] + 0.75 * nx},${base[1] + 0.75 * ny} ${tip[0] + 0.35 * nx},${tip[1] + 0.35 * ny} ${tip[0] - 0.35 * nx},${tip[1] - 0.35 * ny}`} fill="#3d4354" />
      <line x1={base[0] - 0.4 * nx} y1={base[1] - 0.4 * ny} x2={tip[0] - 0.2 * nx} y2={tip[1] - 0.2 * ny} stroke="#a7aebd" strokeWidth={0.3} />
      <line x1={base[0] + ux * 1.2} y1={base[1] + uy * 1.2} x2={base[0] + ux * 5} y2={base[1] + uy * 5} stroke="#7d8496" strokeWidth={2} strokeDasharray="0.45 0.35" />
      <path d={`M${tip[0] - 0.9},${tip[1] + 1.6} L${tip[0]},${tip[1]} L${tip[0] + 0.9},${tip[1] + 1.6}`} fill="none" stroke="#3d4354" strokeWidth={0.5} />
      <circle cx={tip[0]} cy={tip[1] - 0.4} r={1.25} fill="#2b3042" stroke="#6b7285" strokeWidth={0.3} />
      <circle cx={tip[0]} cy={tip[1] - 0.4} r={0.35} fill="#c9ced8" />
      {glow && (
        <g className="tram3d-spark" style={{ transformOrigin: `${tip[0]}px ${tip[1] - 1.7}px` }}>
          <circle cx={tip[0]} cy={tip[1] - 1.7} r={4} fill="url(#tr-spark)" />
          <path d={`M${tip[0]},${tip[1] - 4.2} L${tip[0] + 0.45},${tip[1] - 2.15} L${tip[0] + 2.6},${tip[1] - 1.7} L${tip[0] + 0.45},${tip[1] - 1.25} L${tip[0]},${tip[1] + 0.6} L${tip[0] - 0.45},${tip[1] - 1.25} L${tip[0] - 2.6},${tip[1] - 1.7} L${tip[0] - 0.45},${tip[1] - 2.15} Z`} fill="#ffffff" />
        </g>
      )}

      {/* Flanc : bas jaune, bandeau crème des vitres, liseré, jupe sombre */}
      <polygon points={sideRect(0, Y0, TL, YB)} fill="url(#tr-side)" />
      <polygon points={sideRect(0, YB, TL, YT)} fill="url(#tr-cream)" />
      <polygon points={sideRect(0, YB - 0.4, TL, YB + 0.9)} fill="#c98a00" />
      <polygon points={sideRect(0, Y0, TL, Y0 + 1.8)} fill="#3a3f52" />
      {tramWindows.map((x) => (
        <g key={x}>
          <polygon points={sideRect(x, YB + 2.6, x + 8.2, YW)} fill="url(#tr-glass)" stroke="#6b5a2e" strokeWidth={0.5} />
          <polygon points={sideRect(x + 0.8, YW - 1.6, x + 3.4, YW - 0.6)} fill="rgba(255,255,255,0.75)" />
        </g>
      ))}
      {/* Reflet qui glisse sur les vitres */}
      <g clipPath="url(#tr-glass-clip)">
        <rect className="tram3d-glint" x={-14} y={0} width={8} height={60} fill="url(#tr-glint)" transform="skewX(-25)" />
      </g>
      {/* Porte avant */}
      <polygon points={sideRect(58.4, Y0 + 2, 62.6, YW)} fill="url(#tr-glass)" stroke="#6b5a2e" strokeWidth={0.5} />
      <polygon points={sideRect(58.4, Y0 + 2, 62.6, YB)} fill="#e0a400" stroke="#6b5a2e" strokeWidth={0.4} />
      {/* Numéro 28 sur le flanc */}
      <text x={proj(T, [30, 7.4, 0]).split(',')[0]} y={proj(T, [30, 7.4, 0]).split(',')[1]} fontSize="6.4" fontWeight={800} fill="#6b4a00" fontFamily="Fredoka Variable, system-ui, sans-serif">28</text>
      <polygon points={sideRect(0, Y0, TL, YT)} fill="none" stroke="#3b3320" strokeWidth={0.7} />

      {/* Avant : pare-brise, girouette 28, phare, pare-chocs */}
      <polygon points={frontRect(0, Y0, TD, YT)} fill="url(#tr-front)" stroke="#3b3320" strokeWidth={0.7} />
      <polygon points={frontRect(0, YB, TD, YT)} fill="#e8dcc0" />
      <polygon points={frontRect(1.8, YB + 1.8, TD - 1.8, YW - 0.6)} fill="url(#tr-glass)" stroke="#6b5a2e" strokeWidth={0.5} />
      <polygon points={frontRect(3.5, YW - 0.2, TD - 3.5, YT - 0.6)} fill="#1d2233" />
      <text x={proj(T, [TL, YT - 3.6, 5.6]).split(',')[0]} y={proj(T, [TL, YT - 3.6, 5.6]).split(',')[1]} fontSize="3.6" fontWeight={800} fill="#ffcc33" fontFamily="Fredoka Variable, system-ui, sans-serif">28</text>
      <polygon points={frontRect(0, Y0, TD, Y0 + 1.8)} fill="#2b3042" />
      <circle cx={proj(T, [TL, 10, 7.5]).split(',')[0]} cy={proj(T, [TL, 10, 7.5]).split(',')[1]} r={1.6} fill="#fff6c8" stroke="#6b5a2e" strokeWidth={0.4} className="tram3d-light" />
      <circle cx={proj(T, [TL, 10, 7.5]).split(',')[0]} cy={proj(T, [TL, 10, 7.5]).split(',')[1]} r={4.2} fill="url(#tr-halo)" className="tram3d-halo" />
      <polygon points={frontRect(0, YB - 0.4, TD, YB + 0.9)} fill="#b07800" />
    </svg>
  )
}

/* ------------------------------ La gare ------------------------------ */
// Petite gare lisboète en relief : façade d'azulejos, arcades, toit de tuiles à deux pans, horloge sur le pignon.
const G: [number, number] = [3, 58]
const GL = 40
const GD = 20
const GH = 24
const GR = 34 // faîtage
// Tour de l'horloge : carrée, à cheval sur le faîtage.
const TW = 9.5
const TX = GL / 2 - TW / 2
const TZ = GD / 2 - TW / 2
const TT = 49 // haut de la tour
const TS = 64 // pointe de la flèche
/** Hauteur du toit à la profondeur z (pan avant puis pan arrière). */
function roofAt(z: number): number {
  return z <= GD / 2 ? GH - 0.5 + ((GR - GH + 0.5) * (z + 1.5)) / (GD / 2 + 1.5) : GR - ((GR - GH + 0.5) * (z - GD / 2)) / (GD / 2 + 1.5)
}

export function Station3D({ arrived }: { arrived?: boolean }) {
  const side = (x1: number, y1: number, x2: number, y2: number) => poly(G, [[x1, y1, 0], [x2, y1, 0], [x2, y2, 0], [x1, y2, 0]])
  const arch = (x: number, w: number, y1: number, y2: number) => {
    const a = proj(G, [x, y1, 0]).split(',').map(Number)
    const b = proj(G, [x + w, y2, 0]).split(',').map(Number)
    const r = (b[0] - a[0]) / 2
    return `M${a[0]},${a[1]} L${a[0]},${b[1] + r} A${r},${r} 0 0 1 ${b[0]},${b[1] + r} L${b[0]},${a[1]} Z`
  }
  // Fenêtre en arc sur la face avant de la tour (plan z = TZ).
  const archT = (x: number, w: number, y1: number, y2: number) => {
    const a = proj(G, [x, y1, TZ]).split(',').map(Number)
    const b = proj(G, [x + w, y2, TZ]).split(',').map(Number)
    const r = (b[0] - a[0]) / 2
    return `M${a[0]},${a[1]} L${a[0]},${b[1] + r} A${r},${r} 0 0 1 ${b[0]},${b[1] + r} L${b[0]},${a[1]} Z`
  }
  const [ox, oy] = proj(G, [GL, GH - 5, GD / 2]).split(',').map(Number)
  const [cx, cy] = proj(G, [TX + TW / 2, 42, TZ]).split(',').map(Number)
  const ticks = [0, 90, 180, 270].map((a) => {
    const r = (a * Math.PI) / 180
    return `M${cx + Math.sin(r) * 2.6},${cy - Math.cos(r) * 2.6} L${cx + Math.sin(r) * 3.2},${cy - Math.cos(r) * 3.2}`
  }).join(' ')
  const lit = arrived ? '#ffd76a' : 'url(#st-dark)'
  return (
    <svg className="station3d" viewBox="0 -16 64 80" width={56} height={70} aria-hidden>
      <defs>
        <linearGradient id="st-wall" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fffaf0" />
          <stop offset="1" stopColor="#efe3c8" />
        </linearGradient>
        <linearGradient id="st-gable" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#e6d7b6" />
          <stop offset="1" stopColor="#d4c29c" />
        </linearGradient>
        <linearGradient id="st-roof" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#c4532f" />
          <stop offset="1" stopColor="#e2774b" />
        </linearGradient>
        <linearGradient id="st-dark" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#24406b" />
          <stop offset="1" stopColor="#152a4b" />
        </linearGradient>
        <pattern id="st-azul" width="3.2" height="3.2" patternUnits="userSpaceOnUse">
          <rect width="3.2" height="3.2" fill="#f4f8ff" />
          <path d="M1.6,0.3 L2.9,1.6 L1.6,2.9 L0.3,1.6 Z" fill="#2f63b8" />
          <circle cx="1.6" cy="1.6" r="0.45" fill="#f4f8ff" />
        </pattern>
        <linearGradient id="st-spire" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#4a5d86" />
          <stop offset="1" stopColor="#33446a" />
        </linearGradient>
        <radialGradient id="st-shadow">
          <stop offset="0" stopColor="rgba(20,24,40,0.32)" />
          <stop offset="1" stopColor="rgba(20,24,40,0)" />
        </radialGradient>
      </defs>
      <ellipse cx="34" cy="55" rx="30" ry="5" fill="url(#st-shadow)" />

      {/* Pan arrière du toit (dépasse à droite derrière le pignon) */}
      <polygon points={poly(G, [[-1, GR, GD / 2], [GL + 0.6, GR, GD / 2], [GL + 0.6, GH - 0.5, GD + 1.5], [-1, GH - 0.5, GD + 1.5]])} fill="#a9472a" stroke="#7a2e16" strokeWidth={0.6} />
      {/* Pignon (côté droit) avec un œil-de-bœuf */}
      <polygon points={poly(G, [[GL, 0, 0], [GL, 0, GD], [GL, GH, GD], [GL, GR, GD / 2], [GL, GH, 0]])} fill="url(#st-gable)" stroke="#5a4a2c" strokeWidth={0.6} />
      <circle cx={ox} cy={oy} r={2} fill={lit} stroke="#5a4a2c" strokeWidth={0.5} />

      {/* Façade : soubassement d'azulejos, arcades */}
      <polygon points={side(0, 0, GL, GH)} fill="url(#st-wall)" />
      <polygon points={side(0, 0, GL, 9)} fill="url(#st-azul)" />
      <polygon points={side(0, 9, GL, 10.2)} fill="#2f63b8" />
      <polygon points={side(0, GH - 2.2, GL, GH)} fill="#2f63b8" />
      <path d={arch(4, 8, 0.01, 18)} fill={lit} stroke="#5a4a2c" strokeWidth={0.6} />
      <path d={arch(16, 8, 0.01, 18)} fill={lit} stroke="#5a4a2c" strokeWidth={0.6} />
      <path d={arch(28, 8, 0.01, 18)} fill={lit} stroke="#5a4a2c" strokeWidth={0.6} />
      <polygon points={side(0, 0, GL, GH)} fill="none" stroke="#5a4a2c" strokeWidth={0.7} />

      {/* Toit de tuiles à deux pans (on voit le pan avant) */}
      <polygon points={poly(G, [[-1, GH - 0.5, -1.5], [GL + 0.6, GH - 0.5, -1.5], [GL + 0.6, GR, GD / 2], [-1, GR, GD / 2]])} fill="url(#st-roof)" stroke="#7a2e16" strokeWidth={0.6} />
      {[3, 6, 9].map((f) => {
        const z = -1.5 + ((GD / 2 + 1.5) * f) / 12
        const y = GH - 0.5 + ((GR - GH + 0.5) * f) / 12
        return <polyline key={f} points={poly(G, [[-1, y, z], [GL + 0.6, y, z]])} fill="none" stroke="#9a3c1f" strokeWidth={0.45} />
      })}
      <polyline points={poly(G, [[-1, GR, GD / 2], [GL + 0.6, GR, GD / 2]])} fill="none" stroke="#7a2e16" strokeWidth={1} strokeLinecap="round" />

      {/* Tour de l'horloge au milieu du toit, coiffée d'une flèche en ardoise et d'un épi doré */}
      <polygon points={poly(G, [[TX, roofAt(TZ), TZ], [TX + TW, roofAt(TZ), TZ], [TX + TW, TT, TZ], [TX, TT, TZ]])} fill="url(#st-wall)" stroke="#5a4a2c" strokeWidth={0.5} />
      <polygon points={poly(G, [[TX + TW, roofAt(TZ), TZ], [TX + TW, GR, GD / 2], [TX + TW, roofAt(TZ + TW), TZ + TW], [TX + TW, TT, TZ + TW], [TX + TW, TT, TZ]])} fill="url(#st-gable)" stroke="#5a4a2c" strokeWidth={0.5} />
      <path d={archT(TX + TW / 2 - 1.4, 2.8, roofAt(TZ) + 0.8, 36.5)} fill={lit} stroke="#5a4a2c" strokeWidth={0.4} />
      <polygon points={poly(G, [[TX, 45.8, TZ], [TX + TW, 45.8, TZ], [TX + TW, 46.8, TZ], [TX, 46.8, TZ]])} fill="#2f63b8" />
      <polygon points={poly(G, [[TX + TW, 45.8, TZ], [TX + TW, 45.8, TZ + TW], [TX + TW, 46.8, TZ + TW], [TX + TW, 46.8, TZ]])} fill="#264f94" />
      <circle cx={cx} cy={cy} r={3.6} fill="#fffdf6" stroke="#3a3020" strokeWidth={0.5} />
      <path d={ticks} stroke="#1b2033" strokeWidth={0.45} />
      <path d={`M${cx},${cy} L${cx + 1.5},${cy + 0.5}`} stroke="#1b2033" strokeWidth={0.5} strokeLinecap="round" />
      <path className="station3d-minute" style={{ transformOrigin: `${cx}px ${cy}px` }} d={`M${cx},${cy} L${cx},${cy - 2.4}`} stroke="#1b2033" strokeWidth={0.45} strokeLinecap="round" />
      <circle cx={cx} cy={cy} r={0.35} fill="#1b2033" />
      {/* Corniche */}
      <polygon points={poly(G, [[TX - 0.7, TT, TZ - 0.7], [TX + TW + 0.7, TT, TZ - 0.7], [TX + TW + 0.7, TT + 1.4, TZ - 0.7], [TX - 0.7, TT + 1.4, TZ - 0.7]])} fill="#efe3c8" stroke="#5a4a2c" strokeWidth={0.45} />
      <polygon points={poly(G, [[TX + TW + 0.7, TT, TZ - 0.7], [TX + TW + 0.7, TT, TZ + TW + 0.7], [TX + TW + 0.7, TT + 1.4, TZ + TW + 0.7], [TX + TW + 0.7, TT + 1.4, TZ - 0.7]])} fill="#d4c29c" stroke="#5a4a2c" strokeWidth={0.45} />
      {/* Flèche */}
      <polygon points={poly(G, [[TX - 0.4, TT + 1.4, TZ - 0.4], [TX + TW + 0.4, TT + 1.4, TZ - 0.4], [TX + TW / 2, TS, TZ + TW / 2]])} fill="url(#st-spire)" stroke="#1f2a44" strokeWidth={0.45} />
      <polygon points={poly(G, [[TX + TW + 0.4, TT + 1.4, TZ - 0.4], [TX + TW + 0.4, TT + 1.4, TZ + TW + 0.4], [TX + TW / 2, TS, TZ + TW / 2]])} fill="#2a3858" stroke="#1f2a44" strokeWidth={0.45} />
      <polyline points={poly(G, [[TX + TW / 2, TS, TZ + TW / 2], [TX + TW / 2, TS + 2.6, TZ + TW / 2]])} stroke="#b8861b" strokeWidth={0.5} />
      <circle cx={proj(G, [TX + TW / 2, TS + 3.1, TZ + TW / 2]).split(',')[0]} cy={proj(G, [TX + TW / 2, TS + 3.1, TZ + TW / 2]).split(',')[1]} r={0.8} fill="#f2c14e" stroke="#8a6410" strokeWidth={0.3} />
    </svg>
  )
}

/* ------------------------------ La voie ------------------------------ */
export function TramTrack({ pct, hops, hot }: { pct: number; hops: number; hot: boolean }) {
  const p = Math.max(0, Math.min(100, pct))
  return (
    <div className={`tram-scene${hot ? ' hot' : ''}`} style={{ ['--p' as string]: p / 100 }} role="progressbar" aria-valuenow={p} aria-valuemin={0} aria-valuemax={100} aria-label="Progression de la session">
      {/* Fil électrique tendu entre deux poteaux : la perche du tram frotte dessous. */}
      <div className="tram-wire" aria-hidden />
      <div className="rails">
        <div className="rails-bed" />
        <div className="rails-sleepers" />
        <div className="rail far" />
        <div className="rail near" />
        <div className="rails-done">
          <div className="rail far" />
          <div className="rail near" />
        </div>
        <div className="buffer-stop" />
      </div>
      {/* Le tram va de la gauche jusqu'au quai, sans jamais changer de taille. */}
      <div className="tram-run" aria-hidden>
        <span key={hops} className={`tram3d-wrap${hops ? ' hop' : ''}`}>
          <span className="tram3d-body">
            <Tram3D glow={hot} />
          </span>
        </span>
      </div>
      <span className={`station3d-wrap${p >= 100 ? ' arrived' : ''}`} aria-hidden>
        <Station3D arrived={p >= 100} />
      </span>
    </div>
  )
}
