import { useState } from 'react'
import type { LessonView, PathView, UnitView } from '../core/units'
import { useApp } from './context'
import { TramIcon } from './Motion'

interface Props {
  path: PathView
  /** Mots à réviser (révisions du jour + mots commencés) : une étape « révisions » passe d'abord. */
  reviewCount: number
  /** Une séance interrompue peut être reprise. */
  resumable: boolean
  onLearn: (ids: string[]) => void
  onReplay: (ids: string[]) => void
  onReview: () => void
  onResume: () => void
}

type Node = { kind: 'lesson'; lesson: LessonView } | { kind: 'review' }

const ROW = 86
const WIDTH = 300
const OFFSETS = [0, 58, 88, 58, 0, -58, -88, -58]

const unitName = (u: UnitView) => (u.part ? `${u.title} · ${u.part}` : u.title)

/** Parcours de l'accueil : des unités à thème (« Au restaurant »…), chacune en quelques leçons. */
export function PathMap({ path, reviewCount, resumable, onLearn, onReplay, onReview, onResume }: Props) {
  const { catalog } = useApp()
  const first = Math.max(0, path.currentUnit < 0 ? path.units.length - 1 : path.currentUnit)
  const [shown, setShown] = useState(first)
  const [open, setOpen] = useState<LessonView | null>(null)
  const [list, setList] = useState(false)
  const unit = path.units[Math.min(shown, path.units.length - 1)]
  if (!unit) return null
  const isCurrent = unit.index === path.currentUnit
  const pt = (id: string) => catalog.byId.get(id)?.pt ?? ''
  const fr = (id: string) => catalog.byId.get(id)?.fr ?? ''

  const nodes: Node[] = []
  for (const lesson of unit.lessonViews) {
    if (isCurrent && reviewCount > 0 && lesson.state === 'current') nodes.push({ kind: 'review' })
    nodes.push({ kind: 'lesson', lesson })
  }
  const actionIdx = isCurrent ? nodes.findIndex((n) => n.kind === 'review' || n.lesson.state === 'current') : -1
  const pos = (i: number) => ({ x: WIDTH / 2 + OFFSETS[i % OFFSETS.length], y: 58 + i * ROW })
  const height = 58 + (nodes.length - 1) * ROW + 56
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
  const lastDone = nodes.reduce((acc, n, i) => (n.kind === 'lesson' && n.lesson.state === 'done' ? i : acc), -1)
  const travelled = actionIdx >= 0 ? actionIdx : lastDone
  const reviewLabel = `Réviser ${reviewCount} mot${reviewCount > 1 ? 's' : ''}`
  const bubble = (n: Node) => (resumable ? 'Reprendre' : n.kind === 'review' ? reviewLabel : n.lesson.learned > 0 ? 'Continuer' : 'Commencer')
  const next = path.units[unit.index + 1]
  const lessonWords = (l: LessonView) => l.words.filter((id) => catalog.byId.has(id))

  return (
    <section className="route" aria-label="Ton parcours">
      <div className="unit-banner">
        <button className="district-nav" aria-label="Unité précédente" disabled={unit.index === 0} onClick={() => setShown(unit.index - 1)}>
          ‹
        </button>
        <button className="unit-head" onClick={() => setList(true)} aria-label={`Unité ${unit.index + 1} : ${unitName(unit)}. Voir toutes les unités`}>
          <span className="unit-emoji" aria-hidden>
            {unit.emoji}
          </span>
          <span className="unit-title">
            <span>
              Unité {unit.index + 1} · {unit.done}/{unit.lessons.length} leçons
            </span>
            <b>{unitName(unit)}</b>
          </span>
        </button>
        <button className="district-nav" aria-label="Unité suivante" disabled={unit.index >= path.units.length - 1} onClick={() => setShown(unit.index + 1)}>
          ›
        </button>
      </div>
      <p className="unit-sample" lang="pt-PT">
        {unit.words.slice(0, 5).map(pt).join(' · ')}
        {unit.words.length > 5 ? ' …' : ''}
      </p>

      <div className="route-map" style={{ width: WIDTH, height }}>
        <svg className="rails" width={WIDTH} height={height} aria-hidden>
          <path className="rail-bed" d={curve(0, nodes.length - 1)} />
          <path className="rail-ties" d={curve(0, nodes.length - 1)} />
          {travelled > 0 && <path className="rail-done" d={curve(0, travelled)} />}
        </svg>
        {nodes.map((n, i) => {
          const p = pos(i)
          const state = n.kind === 'review' ? 'review' : n.lesson.state
          const action = i === actionIdx
          const label =
            n.kind === 'review'
              ? reviewLabel
              : `Leçon ${n.lesson.index + 1} : ${lessonWords(n.lesson).slice(0, 3).map(pt).join(', ')}${n.lesson.state === 'done' ? ' (faite)' : ''}`
          return (
            <div key={n.kind === 'review' ? 'review' : n.lesson.index} className="stop-wrap" style={{ left: p.x, top: p.y }}>
              {action && (
                <span className={`stop-bubble ${p.x > WIDTH / 2 ? 'left' : 'right'}`} aria-hidden>
                  {bubble(n)}
                </span>
              )}
              <button
                className={`stop ${state}${action ? ' action' : ''}`}
                aria-label={label}
                onClick={() => (n.kind === 'review' ? (resumable ? onResume() : onReview()) : setOpen(n.lesson))}
              >
                {n.kind === 'review' ? (
                  <ReviewIcon />
                ) : n.lesson.state === 'done' ? (
                  <Check />
                ) : n.lesson.state === 'current' ? (
                  <>
                    <StopRing value={n.lesson.learned} max={n.lesson.words.length} />
                    <TramIcon size={40} />
                  </>
                ) : (
                  <span className="stop-num">{n.lesson.index + 1}</span>
                )}
              </button>
            </div>
          )
        })}
      </div>

      {next && (
        <button className="unit-next" onClick={() => setShown(next.index)}>
          <span aria-hidden>{next.emoji}</span> Ensuite : {unitName(next)}
        </button>
      )}

      {open && (
        <div className="tutor-backdrop" onClick={() => setOpen(null)}>
          <div className="tutor-sheet lesson-sheet" role="dialog" aria-label={`Leçon ${open.index + 1}`} onClick={(e) => e.stopPropagation()}>
            <div className="row spread">
              <span className="muted small" style={{ fontWeight: 700 }}>
                {unit.emoji} {unitName(unit)} · leçon {open.index + 1} sur {unit.lessons.length}
              </span>
              <button className="icon-btn" onClick={() => setOpen(null)} aria-label="Fermer">
                ✕
              </button>
            </div>
            <ul className="lesson-words">
              {lessonWords(open).map((id) => (
                <li key={id}>
                  <b lang="pt-PT">{pt(id)}</b>
                  <span>{fr(id)}</span>
                </li>
              ))}
            </ul>
            {open.state === 'done' ? (
              <button className="btn block" onClick={() => onReplay(lessonWords(open))}>
                Revoir ces mots
              </button>
            ) : resumable ? (
              <button className="btn block cta" onClick={onResume}>
                Reprendre ma séance en cours
              </button>
            ) : (
              <button className="btn block cta" onClick={() => onLearn(lessonWords(open))}>
                {open.learned > 0 ? `Continuer (${open.words.length - open.learned} mots)` : 'Commencer'}
              </button>
            )}
          </div>
        </div>
      )}

      {list && (
        <div className="tutor-backdrop" onClick={() => setList(false)}>
          <div className="tutor-sheet" role="dialog" aria-label="Toutes les unités" onClick={(e) => e.stopPropagation()}>
            <div className="row spread">
              <b>Toutes les unités</b>
              <button className="icon-btn" onClick={() => setList(false)} aria-label="Fermer">
                ✕
              </button>
            </div>
            <div className="unit-list">
              {path.units.map((u) => (
                <button
                  key={u.key}
                  className={`unit-row${u.index === path.currentUnit ? ' current' : ''}`}
                  onClick={() => {
                    setShown(u.index)
                    setList(false)
                  }}
                >
                  <span className="unit-emoji small" aria-hidden>
                    {u.emoji}
                  </span>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <b>{unitName(u)}</b>
                    <span className="unit-bar">
                      <i style={{ width: `${(u.learned / Math.max(1, u.words.length)) * 100}%` }} />
                    </span>
                  </span>
                  <span className="small muted">
                    {u.learned}/{u.words.length}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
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
