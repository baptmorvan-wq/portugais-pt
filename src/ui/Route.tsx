import { useState } from 'react'
import { buildRoute, STOPS_PER_DISTRICT, districtName, type RouteStop } from '../core/route'
import { TramIcon } from './Motion'

interface Props {
  learned: number
  total: number
  /** Mots à réviser (révisions du jour + mots commencés) : un arrêt « révisions » passe d'abord. */
  reviewCount: number
  /** Une séance interrompue peut être reprise. */
  resumable: boolean
  onLearnStop: (wordsLeft: number) => void
  onReview: () => void
  onResume: () => void
  onReplayStop: (stop: number) => void
}

type Node = { kind: 'stop'; stop: RouteStop } | { kind: 'review' }

const ROW = 86
const WIDTH = 300
const OFFSETS = [0, 58, 88, 58, 0, -58, -88, -58]

/** Parcours de l'accueil : le tram 28 avance d'arrêt en arrêt, quartier par quartier. */
export function RouteMap({ learned, total, reviewCount, resumable, onLearnStop, onReview, onResume, onReplayStop }: Props) {
  const route = buildRoute(learned, total)
  const [shown, setShown] = useState(route.currentDistrict)
  const [showAll, setShowAll] = useState(false)
  const district = route.districts[Math.min(shown, route.districts.length - 1)]
  const isCurrent = district.index === route.currentDistrict

  const all: Node[] = []
  for (const stop of district.stops) {
    if (isCurrent && reviewCount > 0 && stop.state === 'current') all.push({ kind: 'review' })
    all.push({ kind: 'stop', stop })
  }
  if (isCurrent && reviewCount > 0 && route.current < 0) all.push({ kind: 'review' })
  // Dans le quartier en cours, on ne garde qu'un arrêt fait avant celui sur lequel agir,
  // pour que le prochain pas soit visible sans faire défiler.
  const firstAction = isCurrent ? all.findIndex((n) => n.kind === 'review' || (n.kind === 'stop' && n.stop.state === 'current')) : -1
  const hidden = isCurrent && !showAll && firstAction > 1 ? firstAction - 1 : 0
  const nodes = all.slice(hidden)

  // Premier arrêt sur lequel agir : c'est lui qui porte la bulle.
  const actionIdx = !isCurrent ? -1 : nodes.findIndex((n) => n.kind === 'review' || (n.kind === 'stop' && n.stop.state === 'current'))
  const pos = (i: number) => ({ x: WIDTH / 2 + OFFSETS[(i + hidden) % OFFSETS.length], y: 58 + i * ROW })
  const height = 58 + (nodes.length - 1) * ROW + 70
  const curve = (from: number, to: number) => {
    let d = ''
    for (let i = from; i <= to; i++) {
      const p = pos(i)
      if (i === from) d += `M${p.x} ${p.y}`
      else {
        const q = pos(i - 1)
        d += ` C${q.x} ${q.y + ROW / 2} ${p.x} ${p.y - ROW / 2} ${p.x} ${p.y}`
      }
    }
    return d
  }
  // Partie déjà parcourue : jusqu'au dernier arrêt fait (ou jusqu'à l'arrêt en cours).
  const lastDone = nodes.reduce((acc, n, i) => (n.kind === 'stop' && n.stop.state === 'done' ? i : acc), -1)
  const travelled = actionIdx >= 0 ? actionIdx : lastDone

  const bubble = (n: Node) => {
    if (resumable) return 'Reprendre'
    if (n.kind === 'review') return `Réviser ${reviewCount} mot${reviewCount > 1 ? 's' : ''}`
    return n.stop.learned > 0 ? 'Continuer' : 'Commencer'
  }
  const act = (n: Node) => {
    if (n.kind === 'review') return resumable ? onResume() : onReview()
    if (n.stop.state === 'done') return onReplayStop(n.stop.index)
    if (n.stop.state === 'current') return resumable ? onResume() : onLearnStop(n.stop.size - n.stop.learned)
  }

  return (
    <section className="route" aria-label="Ton parcours">
      <div className="district">
        <button className="district-nav" aria-label="Quartier précédent" disabled={district.index === 0} onClick={() => setShown(district.index - 1)}>
          ‹
        </button>
        <div className="district-title">
          <span>Quartier {district.index + 1}</span>
          <b>{district.name}</b>
        </div>
        <div className="district-count" aria-label={`${district.done} arrêts sur ${district.stops.length}`}>
          {district.done}/{district.stops.length}
        </div>
        <button
          className="district-nav"
          aria-label="Quartier suivant"
          disabled={district.index >= route.districts.length - 1}
          onClick={() => setShown(district.index + 1)}
        >
          ›
        </button>
      </div>

      {hidden > 0 && (
        <button className="route-earlier" onClick={() => setShowAll(true)}>
          ✓ {hidden} arrêt{hidden > 1 ? 's' : ''} plus tôt
        </button>
      )}
      <div className="route-map" style={{ width: WIDTH, height }}>
        <svg className="rails" width={WIDTH} height={height} aria-hidden>
          {hidden > 0 && <path className="rail-done" d={`M${pos(0).x} ${pos(0).y - 50} L${pos(0).x} ${pos(0).y}`} />}
          <path className="rail-bed" d={curve(0, nodes.length - 1)} />
          <path className="rail-ties" d={curve(0, nodes.length - 1)} />
          {travelled > 0 && <path className="rail-done" d={curve(0, travelled)} />}
        </svg>
        {nodes.map((n, i) => {
          const p = pos(i)
          const state = n.kind === 'review' ? 'review' : n.stop.state
          const action = i === actionIdx
          const label =
            n.kind === 'review'
              ? `Réviser ${reviewCount} mot${reviewCount > 1 ? 's' : ''}`
              : n.stop.state === 'current'
                ? `${bubble(n)} l’arrêt ${n.stop.index + 1} (${n.stop.learned} mots sur ${n.stop.size})`
                : `Arrêt ${n.stop.index + 1}${n.stop.state === 'done' ? ', fait : le rejouer' : ', à venir'}`
          return (
            <div key={n.kind === 'review' ? 'review' : n.stop.index} className="stop-wrap" style={{ left: p.x, top: p.y }}>
              {action && (
                <span className={`stop-bubble ${p.x > WIDTH / 2 ? 'left' : 'right'}`} aria-hidden>
                  {bubble(n)}
                </span>
              )}
              <button className={`stop ${state}${action ? ' action' : ''}`} aria-label={label} disabled={state === 'locked'} onClick={() => act(n)}>
                {n.kind === 'review' ? (
                  <ReviewIcon />
                ) : n.stop.state === 'done' ? (
                  <Check />
                ) : n.stop.state === 'current' ? (
                  <>
                    <StopRing value={n.stop.learned} max={n.stop.size} />
                    <TramIcon size={40} />
                  </>
                ) : (
                  <span className="stop-num">{(n.stop.index % STOPS_PER_DISTRICT) + 1}</span>
                )}
              </button>
            </div>
          )
        })}
        {district.index < route.districts.length - 1 && (
          <div className="terminus" style={{ top: height - 22 }}>
            {districtName(district.index + 1)} →
          </div>
        )}
      </div>
    </section>
  )
}

function StopRing({ value, max }: { value: number; max: number }) {
  const r = 44
  const c = 2 * Math.PI * r
  return (
    <svg className="stop-ring" viewBox="0 0 96 96" aria-hidden>
      <circle cx="48" cy="48" r={r} className="track" />
      <circle cx="48" cy="48" r={r} className="fill" strokeDasharray={c} strokeDashoffset={c * (1 - Math.min(1, value / max))} />
    </svg>
  )
}

function Check() {
  return (
    <svg width="30" height="30" viewBox="0 0 24 24" aria-hidden>
      <path d="M5 12.5l4.2 4.2L19 7" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function ReviewIcon() {
  return (
    <svg width="30" height="30" viewBox="0 0 24 24" aria-hidden>
      <path d="M20 12a8 8 0 1 1-2.6-5.9" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" />
      <path d="M20 4v5h-5" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
