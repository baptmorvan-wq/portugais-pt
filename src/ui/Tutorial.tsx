// Didacticiels interactifs : Sardi parle dans une bulle, l'écran s'assombrit autour de l'élément
// montré, et pour les étapes « à toi » l'élève touche lui-même le bouton entouré (le seul qui réagit).
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react'
import { TUTORIALS, markTutorialSeen, resetTutorial, seenTutorials, tutorialsEnabled, type Tutorial, type TutoTab } from '../core/tutorials'
import { Sardi } from './Sardi'
import { useApp } from './context'

// ---------- Revoir un didacticiel depuis Réglages ----------

const navSubs = new Set<(t: TutoTab) => void>()
/** L'app change d'onglet quand on revoit le didacticiel d'une section. */
export function onTutorialNav(f: (t: TutoTab) => void) {
  navSubs.add(f)
  return () => {
    navSubs.delete(f)
  }
}

/** Remet le didacticiel à zéro ; renvoie un message s'il ne démarre pas tout de suite. */
export function replayTutorial(t: Tutorial): string | null {
  resetTutorial(t.id)
  t.with?.forEach(resetTutorial)
  if (t.tab) {
    const tab = t.tab
    navSubs.forEach((f) => f(tab))
    return null
  }
  return `« ${t.title} » reviendra ${t.where ?? 'au prochain passage'}.`
}

/** Premier élément visible qui correspond au sélecteur. */
function findTarget(sel: string): HTMLElement | null {
  for (const el of document.querySelectorAll<HTMLElement>(sel)) {
    const r = el.getBoundingClientRect()
    if (r.width > 0 && r.height > 0) return el
  }
  return null
}

/** Fenêtres déjà ouvertes : on ne lance pas de didacticiel par-dessus. */
const BUSY = '.tutor-backdrop, .fiche-backdrop, .streak-up, .nw-splash, #splash:not(.out)'
/** L'écran doit rester affiché un instant avant que Sardi ne commence. */
const SETTLE_MS = 700
const DEFAULT_WAIT = 2500
const PAD = 8

type Box = { x: number; y: number; w: number; h: number }

export function TutorialLayer() {
  const { settings } = useApp()
  const [run, setRun] = useState<{ t: Tutorial; i: number } | null>(null)
  const [box, setBox] = useState<Box | null>(null)
  const [shown, setShown] = useState(0)
  const target = useRef<HTMLElement | null>(null)
  const step = run ? run.t.steps[run.i] : null
  const stepKey = run ? `${run.t.id}:${run.i}` : ''

  /** Avance d'une étape, seulement si on est encore à l'étape `i` (évite les doubles sauts). */
  const advanceFrom = useCallback((i: number) => {
    setRun((r) => {
      if (!r || r.i !== i) return r
      if (i + 1 >= r.t.steps.length) {
        markTutorialSeen(r.t.id)
        return null
      }
      return { ...r, i: i + 1 }
    })
  }, [])

  const skip = useCallback(() => {
    setRun((r) => {
      if (r) markTutorialSeen(r.t.id)
      return null
    })
  }, [])

  // Guetteur : un écran pas encore présenté apparaît → son didacticiel démarre.
  useEffect(() => {
    if (run || !tutorialsEnabled()) return
    const since: Record<string, number> = {}
    const id = setInterval(() => {
      if (document.querySelector(BUSY)) return
      const seen = seenTutorials()
      for (const t of TUTORIALS) {
        if (seen.has(t.id)) continue
        if (!findTarget(t.trigger)) {
          delete since[t.id]
          continue
        }
        since[t.id] ??= Date.now()
        if (Date.now() - since[t.id] >= SETTLE_MS) {
          setRun({ t, i: 0 })
          return
        }
      }
    }, 250)
    return () => clearInterval(id)
  }, [run])

  // Suit l'élément montré (il peut bouger, apparaître après un changement d'écran ou ne jamais venir).
  useEffect(() => {
    target.current = null
    setBox(null)
    if (!run || !step?.target) return
    const i = run.i
    const sel = step.target
    const t0 = Date.now()
    let lastSeen = 0
    let scrolled = false
    let raf = 0
    const loop = () => {
      const el = findTarget(sel)
      if (el) {
        lastSeen = Date.now()
        target.current = el
        let r = el.getBoundingClientRect()
        if (!scrolled) {
          scrolled = true
          if (r.top < 70 || r.bottom > innerHeight - 110) {
            el.scrollIntoView({ block: 'center', behavior: 'auto' })
            r = el.getBoundingClientRect()
          }
        }
        const x = Math.max(4, r.left - PAD)
        const y = Math.max(4, r.top - PAD)
        const b = { x, y, w: Math.min(innerWidth - 4, r.right + PAD) - x, h: Math.min(innerHeight - 4, r.bottom + PAD) - y }
        setBox((p) => (p && Math.abs(p.x - b.x) < 0.5 && Math.abs(p.y - b.y) < 0.5 && Math.abs(p.w - b.w) < 0.5 && Math.abs(p.h - b.h) < 0.5 ? p : b))
      } else {
        target.current = null
        setBox(null)
        // Cible absente (écran différent, élément optionnel) : on passe à la suite.
        if (Date.now() - Math.max(t0, lastSeen) > (step.wait ?? DEFAULT_WAIT)) {
          advanceFrom(i)
          return
        }
      }
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stepKey])

  // Étape « à toi » : le toucher de l'élève sur le bouton entouré fait avancer.
  useEffect(() => {
    if (!run || !step?.tap) return
    const i = run.i
    const on = (e: Event) => {
      const el = target.current
      if (el && e.target instanceof Node && el.contains(e.target)) setTimeout(() => advanceFrom(i), 350)
    }
    window.addEventListener('click', on, true)
    return () => window.removeEventListener('click', on, true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stepKey])

  // Sardi parle : le texte s'écrit petit à petit (d'un coup sans animations).
  useEffect(() => {
    if (!step) return
    const len = step.text.length
    if (!settings.animations) {
      setShown(len)
      return
    }
    setShown(0)
    const id = setInterval(() => setShown((n) => (n >= len ? n : n + 1)), 24)
    return () => clearInterval(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stepKey, settings.animations])

  useEffect(() => {
    if (!run) return
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') skip()
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [run, skip])

  if (!run || !step) return null
  // En attente de l'élément (changement d'écran) : rien ne se touche, rien ne s'affiche.
  if (step.target && !box) return <div className="tuto-layer" aria-hidden><div className="tuto-block" style={{ inset: 0 }} /></div>

  const vw = innerWidth
  const vh = innerHeight
  const last = run.i === run.t.steps.length - 1
  const talking = shown < step.text.length

  // Bulle : de l'autre côté de l'élément montré, là où il y a de la place.
  let pos: CSSProperties
  if (!box) pos = { top: '50%', transform: 'translateY(-50%)' }
  else if (box.y + box.h / 2 > vh / 2) pos = box.y > 200 ? { bottom: vh - box.y + 12 } : { top: 'calc(10px + env(safe-area-inset-top))' }
  else pos = box.y + box.h < vh - 220 ? { top: box.y + box.h + 12 } : { bottom: 'calc(10px + env(safe-area-inset-bottom))' }

  const blockers: CSSProperties[] =
    box && step.tap
      ? [
          { left: 0, top: 0, width: vw, height: box.y },
          { left: 0, top: box.y + box.h, width: vw, height: Math.max(0, vh - box.y - box.h) },
          { left: 0, top: box.y, width: box.x, height: box.h },
          { left: box.x + box.w, top: box.y, width: Math.max(0, vw - box.x - box.w), height: box.h },
        ]
      : [{ inset: 0 }]

  return (
    <div className="tuto-layer" data-tuto-run={run.t.id}>
      {blockers.map((s, k) => (
        <div key={k} className="tuto-block" style={s} />
      ))}
      {box ? (
        <div className={`tuto-hole${step.tap ? ' tap' : ''}`} style={{ left: box.x, top: box.y, width: box.w, height: box.h }} aria-hidden />
      ) : (
        <div className="tuto-dim" aria-hidden />
      )}
      <div key={stepKey} className="tuto-bubble" style={pos} role="dialog" aria-label="Sardi te guide" aria-live="polite">
        <span className={`tuto-sardi${talking ? ' talking' : ''}`}>
          <Sardi size={68} talk={talking} />
        </span>
        <div className="tuto-card" onClick={() => setShown(step.text.length)}>
          <p>
            <span>{step.text.slice(0, shown)}</span>
            <span className="tuto-rest" aria-hidden>
              {step.text.slice(shown)}
            </span>
          </p>
          <div className="tuto-foot">
            <button type="button" className="linkish small" data-nosfx onClick={skip}>
              Passer
            </button>
            <span className="tuto-count" aria-label={`Étape ${run.i + 1} sur ${run.t.steps.length}`}>
              {run.t.steps.map((_, k) => (
                <i key={k} className={k === run.i ? 'on' : k < run.i ? 'done' : ''} />
              ))}
            </span>
            {step.tap ? (
              <span className="tuto-do">À toi !</span>
            ) : (
              <button type="button" className="btn small" onClick={() => advanceFrom(run.i)}>
                {last ? 'Compris !' : 'Suivant'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

/** Réglages › Didacticiels : revoir chaque visite guidée. */
export function TutorialSettings() {
  const [msg, setMsg] = useState<string | null>(null)
  return (
    <>
      <h2>Didacticiels</h2>
      <div className="card stack tuto-settings">
        {TUTORIALS.filter((t) => !t.hidden).map((t) => (
          <div key={t.id} className="row spread">
            <span style={{ fontWeight: 700 }}>{t.title}</span>
            <button type="button" className="btn ghost small" onClick={() => setMsg(replayTutorial(t))}>
              Revoir
            </button>
          </div>
        ))}
        {msg && (
          <div className="notice info small" role="status">
            {msg}
          </div>
        )}
      </div>
    </>
  )
}
