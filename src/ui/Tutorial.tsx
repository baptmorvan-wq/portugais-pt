// Didacticiels interactifs : Sardi parle dans une bulle, l'écran s'assombrit autour de l'élément
// montré, et pour les étapes « à toi » l'élève touche lui-même le bouton entouré (le seul qui réagit).
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { TUTORIALS, markTutorialSeen, resetTutorial, seenTutorials, tutorialsEnabled, type Tutorial, type TutoTab } from '../core/tutorials'
import { preloadTutoSounds, sfx } from '../platform/feedback'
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
  // Sons et bulles : Sardi nage jusqu'à sa place (début, ou bulle qui change de côté), fait des bulles en parlant.
  const sound = useRef(settings.sound)
  sound.current = settings.sound
  const sardiAt = useRef<HTMLSpanElement | null>(null)
  const [burst, setBurst] = useState<{ x: number; y: number; k: number } | null>(null)
  const lastSide = useRef<string | null>(null)
  const announced = useRef<{ key: string; swim: boolean }>({ key: '', swim: false })
  const ended = useRef(false)
  const sardiRect = useRef<DOMRect | null>(null)

  /** Avance d'une étape, seulement si on est encore à l'étape `i` (évite les doubles sauts). */
  const advanceFrom = useCallback((i: number) => {
    setRun((r) => {
      if (!r || r.i !== i) return r
      if (i + 1 >= r.t.steps.length) {
        markTutorialSeen(r.t.id)
        ended.current = true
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

  useEffect(() => {
    if (!burst) return
    const id = setTimeout(() => setBurst(null), 2200)
    return () => clearTimeout(id)
  }, [burst])

  // Didacticiel terminé (pas passé) : gerbe de bulles qui partent de Sardi.
  useEffect(() => {
    if (run) {
      preloadTutoSounds()
      return
    }
    lastSide.current = null
    if (!ended.current) return
    ended.current = false
    if (sound.current) sfx.tutoDone()
    const r = sardiRect.current
    if (r && settings.animations) setBurst({ x: r.left + r.width * 0.25, y: r.top + r.height * 0.5, k: Date.now() })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run])

  // Étape « à toi » : le toucher de l'élève sur le bouton entouré fait avancer.
  useEffect(() => {
    if (!run || !step?.tap) return
    const i = run.i
    const on = (e: Event) => {
      const el = target.current
      if (el && e.target instanceof Node && el.contains(e.target)) {
        if (sound.current) sfx.tutoPop()
        setTimeout(() => advanceFrom(i), 350)
      }
    }
    window.addEventListener('click', on, true)
    return () => window.removeEventListener('click', on, true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stepKey])

  // Ce qui est à l'écran maintenant : la bulle (ou rien, en attendant l'élément à montrer).
  const ready = !!run && !!step && !(step.target && !box)
  const vh = typeof innerHeight === 'number' ? innerHeight : 800
  const side = !box ? 'mid' : box.y + box.h / 2 > vh / 2 ? (box.y > 200 ? 'above' : 'top') : box.y + box.h < vh - 220 ? 'below' : 'bottom'
  // Décidé une seule fois par étape : Sardi nage jusqu'à sa place (1re étape, ou la bulle change de côté).
  if (ready && announced.current.key !== stepKey) {
    announced.current = { key: stepKey, swim: lastSide.current !== side }
    lastSide.current = side
  }
  const swim = ready && announced.current.key === stepKey && announced.current.swim

  // Sardi parle : le texte s'écrit petit à petit (d'un coup sans animations), une fois arrivée à sa place.
  useEffect(() => {
    if (!step) return
    const len = step.text.length
    if (!settings.animations) {
      setShown(len)
      return
    }
    setShown(0)
    let id = 0
    const start = setTimeout(() => {
      id = window.setInterval(() => setShown((n) => (n >= len ? n : n + 1)), 24)
    }, swim ? 650 : 0)
    return () => {
      clearTimeout(start)
      clearInterval(id)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stepKey, ready, settings.animations])

  useEffect(() => {
    if (!run) return
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') skip()
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [run, skip])


  // Son de chaque étape, au moment où la bulle apparaît.
  useEffect(() => {
    if (!ready || !sound.current) return
    if (announced.current.swim) sfx.tutoSwim()
    else sfx.tutoBlub()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, stepKey])

  // Position de Sardi une fois arrivée (pour la gerbe de bulles de la fin).
  useEffect(() => {
    if (!ready) return
    const id = setTimeout(() => {
      sardiRect.current = sardiAt.current?.getBoundingClientRect() ?? null
    }, 1000)
    return () => clearTimeout(id)
  }, [ready, stepKey])

  const sea = useMemo(() => seaBubbles(run?.t.id ?? ''), [run?.t.id])
  const burstEl = burst && <BubbleBurst key={burst.k} x={burst.x} y={burst.y} />

  if (!run || !step) return burstEl || null
  // En attente de l'élément (changement d'écran) : rien ne se touche, rien ne s'affiche.
  if (!ready) return <div className="tuto-layer" aria-hidden><div className="tuto-block" style={{ inset: 0 }} /></div>

  const vw = innerWidth
  const last = run.i === run.t.steps.length - 1
  const talking = shown < step.text.length

  // Bulle : de l'autre côté de l'élément montré, là où il y a de la place.
  const pos: CSSProperties =
    side === 'mid' ? { top: '50%', transform: 'translateY(-50%)' }
    : side === 'above' ? { bottom: vh - box!.y + 12 }
    : side === 'top' ? { top: 'calc(10px + env(safe-area-inset-top))' }
    : side === 'below' ? { top: box!.y + box!.h + 12 }
    : { bottom: 'calc(10px + env(safe-area-inset-bottom))' }

  const blockers: CSSProperties[] =
    box && step.tap
      ? [
          { left: 0, top: 0, width: vw, height: box.y },
          { left: 0, top: box.y + box.h, width: vw, height: Math.max(0, vh - box.y - box.h) },
          { left: 0, top: box.y, width: box.x, height: box.h },
          { left: box.x + box.w, top: box.y, width: Math.max(0, vw - box.x - box.w), height: box.h },
        ]
      : [{ inset: 0 }]

  // Sardi arrive de la droite (elle nage tête à gauche) en laissant une traînée de bulles.
  const swimFrom = Math.min(vw, 600) + 40
  const trail = swim ? [0.16, 0.3, 0.44, 0.58, 0.72, 0.86].map((f) => ({ x: 30 + f * (swimFrom - 30), d: Math.pow(1 - f, 1.7) * 0.62 })) : []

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
      <div className="tuto-sea" aria-hidden>
        {sea.map((b, k) => (
          <i key={k} style={{ left: `${b.x}%`, width: b.s, height: b.s, animationDuration: `${b.dur}s, ${b.sway}s`, animationDelay: `${b.delay}s, ${b.delay}s` }} />
        ))}
      </div>
      <div key={stepKey} className={`tuto-bubble${swim ? ' swim' : ''}`} style={{ ...pos, ['--swim-from' as string]: `${swimFrom}px` }} role="dialog" aria-label="Sardi te guide" aria-live="polite">
        {trail.map((b, k) => (
          <i key={k} className="tuto-trail" style={{ left: b.x, animationDelay: `${b.d}s` }} aria-hidden />
        ))}
        <span className="tuto-swimmer" ref={sardiAt}>
          <span className={`tuto-sardi${talking ? ' talking' : ''}`}>
            <Sardi size={68} talk={talking} />
          </span>
          <span className="tuto-mouth" aria-hidden>
            <i />
            <i />
            <i />
          </span>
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
              <button type="button" className="btn small" data-nosfx onClick={() => advanceFrom(run.i)}>
                {last ? 'Compris !' : 'Suivant'}
              </button>
            )}
          </div>
        </div>
      </div>
      {burstEl}
    </div>
  )
}

type SeaBubble = { x: number; s: number; dur: number; sway: number; delay: number }
/** Bulles qui montent doucement sur l'écran assombri pendant tout le didacticiel (toujours les mêmes pour un didacticiel). */
function seaBubbles(seed: string): SeaBubble[] {
  let h = 2166136261
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  const rnd = () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909)
    return ((h >>>= 0) % 10000) / 10000
  }
  return Array.from({ length: 11 }, (_, k) => {
    const s = 6 + Math.round(rnd() * rnd() * 22)
    return { x: (k + 0.2 + rnd() * 0.6) * (100 / 11), s, dur: 7 + (28 - s) * 0.25 + rnd() * 3, sway: 2.4 + rnd() * 1.8, delay: -rnd() * 9 }
  })
}

/** Fin du didacticiel : une gerbe de bulles part de Sardi et monte. */
function BubbleBurst({ x, y }: { x: number; y: number }) {
  const bubbles = useMemo(
    () =>
      Array.from({ length: 22 }, (_, k) => {
        const a = (k / 22) * Math.PI * 2
        return { dx: 40 + Math.cos(a) * (40 + Math.random() * 70), dy: -140 - Math.random() * 240, s: 8 + Math.random() * 20, d: Math.random() * 0.3, dur: 1.2 + Math.random() * 0.6 }
      }),
    [],
  )
  return (
    <div className="tuto-burst" style={{ left: x, top: y }} aria-hidden>
      {bubbles.map((b, k) => (
        <i key={k} style={{ width: b.s, height: b.s, ['--dx' as string]: `${b.dx}px`, ['--dy' as string]: `${b.dy}px`, animationDelay: `${b.d}s`, animationDuration: `${b.dur}s` }} />
      ))}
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
