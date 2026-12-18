import { biasTranscripts } from '../core/expectedSpeech'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { MnemoTip } from './Mnemo'
import type { Exercise } from '../core/exercises'
import type { Item } from '../core/types'
import { compareSpeech, matchAnswer, normalize, type MatchQuality, type SpeechResult } from '../core/text'
import { shuffle, mulberry32 } from '../core/rng'
import { listenOnce, sttSupported, cancelListening, stopListening } from '../platform/stt'
import { recorderSupported, startRecording } from '../platform/recorder'
import { PtText } from './PtText'
import { TutorButton } from './Tutor'
import { SentenceVerbs, TenseHint, verbOf } from './Verbs'
import { AudioButton, AudioPair, useSpeak } from './Audio'
import { IconMic, IconPlay } from './icons'
import { HapticTap } from './Haptic'
import { Lottie } from './Lottie'
import { useApp } from './context'
import { useMotion } from './Motion'
import { haptic, sfx } from '../platform/feedback'
import { setEasy } from '../data/repo'
import { Drawn, Picture } from './Drawn'
import { hintText } from '../core/hint'
import { PhraseCorrection, type PhraseFeedback } from './Phrase'

/** Marqueurs pour les tests automatisés de bout en bout (jamais actifs en usage normal). */
const TEST = typeof window !== 'undefined' && !!(window as unknown as { __FALA_TEST__?: boolean }).__FALA_TEST__

export interface Result {
  correct: boolean
  given?: string
  quality?: MatchQuality
  /** Mot proche reconnu (réponse « presque »), écrit correctement. */
  near?: string
  speech?: SpeechResult
  /** Auto-évaluation (repli sans reconnaissance vocale). */
  selfAssessed?: boolean
  /** Temps imposé pour la note FSRS (« Presque » = réponse lente). */
  ms?: number
  /** Piège pour francophone : la réponse a été donnée avec assurance. */
  confident?: boolean
  /** Indices utilisés (exercice écrit) : un mot trouvé avec aide n'est pas su. */
  hints?: number
  /** « Je ne sais pas » : réponse montrée tout de suite, sans deviner. */
  gaveUp?: boolean
  /** Phrase à traduire : de quoi afficher la correction. */
  phrase?: PhraseFeedback
}

const TYPE_LABEL: Record<string, string> = {
  pt2fr: 'Reconnaître',
  fr2pt: 'Retrouver le mot',
  listen: 'Écoute',
  cloze: 'Dans une phrase',
  conj: 'Conjugaison',
  order: 'Construire la phrase',
  speak: 'À l’oral',
  say: 'De mémoire',
  type: 'Écrire',
  image: 'Nomme l’image',
  trap: 'Piège pour francophone',
  phrase: 'Traduire une phrase',
}

// ---------------- Fiche découverte ----------------

export function IntroCard({ item, reminder, onNext }: { item: Item; reminder?: boolean; onNext: () => void }) {
  const say = useSpeak()
  const { settings } = useApp()
  const nextBtn = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    // Son « nouveau mot », juste avant que la voix dise le mot.
    if (!reminder && settings.sound) sfx.newWord()
    if (!reminder && settings.haptics) haptic('newword')
    // Focus clavier sans faire défiler (petits écrans).
    nextBtn.current?.focus({ preventScroll: true })
    window.scrollTo(0, 0)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.id])
  // Nouveau mot : écrit dès que la voix le dit (demande de Baptiste, 10/12).
  const motion = useMotion()
  useEffect(() => {
    // Tentative de lecture automatique (peut être bloquée par iOS sans toucher).
    const t = setTimeout(() => {
      void say(item.pt).catch(() => undefined)
    }, reminder ? 250 : motion ? NEW_WORD_SPLASH_MS - 200 : 600) // laisse passer l'annonce et le son « nouveau mot »
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.id])
  // Annonce « Nouveau mot ! » (≈ 1,7 s) avant la fiche, si les animations sont permises.
  const [splash, setSplash] = useState(!reminder && motion)
  useEffect(() => {
    const on = !reminder && motion
    setSplash(on)
    if (!on) return
    const t = setTimeout(() => setSplash(false), NEW_WORD_SPLASH_MS)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.id])
  const after = splash ? ' after-splash' : ''
  return (
    <>
      {splash && <NewWordSplash />}
      <div className={`ex-label${after}`}>{reminder ? 'Rappel' : 'Nouveau mot'}</div>
      <div className={`learn-card${after}`} style={{ marginTop: 10 }}>
        <div className="top">
          <div className="row spread">
            <span className="badge soft">{item.level}</span>
            <span className="row" style={{ gap: 8 }}>
              <span className="muted small">{item.themes.find((t) => t !== 'ma liste') ?? ''}</span>
              <TutorButton context={itemContext(item, 'Nouveau mot (fiche de découverte)')} label="Demander à Sardi (IA)" />
            </span>
          </div>
          <div style={{ fontSize: 22, fontWeight: 800, marginTop: 8 }}>{item.fr}</div>
        </div>
        <div className="pt">
          <div className="prompt-word" lang="pt-PT">
            {item.pt}
          </div>
          {item.alt?.length ? <div className="small" style={{ opacity: 0.85, marginTop: 4 }}>Aussi : {item.alt.join(', ')}</div> : null}
          <div className="row" style={{ marginTop: 12, gap: 8 }}>
            <AudioButton text={item.pt} label="Écouter" />
            <AudioButton text={item.pt} slow label="Lentement" />
          </div>
        </div>
        <div className="example">
          <PtText text={item.ex.pt} style={{ fontSize: 19, fontWeight: 700, display: 'block' }} />
          <div className="small muted" style={{ marginTop: 2 }}>Touche un mot pour sa traduction.</div>
          <div className="muted" style={{ marginTop: 4 }}>
            {item.ex.fr}
          </div>
          <div style={{ marginTop: 10 }}>
            <AudioPair text={item.ex.pt} />
          </div>
          <SentenceVerbs text={item.ex.pt} prefer={verbOf(item)} />
        </div>
        <OtherSense item={item} />
        {item.note && (isFalseFriend(item.note) ? <div className="note faux-ami"><Drawn name="warning" className="ic" />{item.note}</div> : <div className="note"><Drawn name="idea" className="ic" />{item.note}</div>)}
      </div>
      <div className={after.trim() || undefined} style={{ marginTop: 'auto', paddingTop: 16 }}>
        {!reminder && <div className="small muted say-hint">Répète-le à voix haute.</div>}
        <button className="btn block" data-nosfx data-tuto={reminder ? undefined : 'je-l-ai-dit'} onClick={onNext} ref={nextBtn}>
          {reminder ? 'C’est noté' : 'Je l’ai dit'}
        </button>
      </div>
    </>
  )
}

/** Durée de l'annonce « Nouveau mot ! » : la fiche monte pendant que l'annonce s'efface. */
const NEW_WORD_SPLASH_MS = 1700

/** Annonce éclair d'un nouveau mot : étiquette jaune qui surgit, halo, reflet, puis s'envole. */
function NewWordSplash() {
  return (
    <div className="nw-splash" aria-hidden>
      <div className="nw-halo" />
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <span key={i} className="nw-spark" style={{ ['--a' as string]: `${i * 60 + 30}deg` }} />
      ))}
      <div className="nw-pill">
        <svg className="nw-star" width="22" height="22" viewBox="0 0 24 24" aria-hidden>
          <path d="M12 1.5c.6 4.9 2.6 8.3 10.5 10.5-7.9 2.2-9.9 5.6-10.5 10.5-.6-4.9-2.6-8.3-10.5-10.5C9.4 9.8 11.4 6.4 12 1.5z" fill="currentColor" />
        </svg>
        Nouveau mot
      </div>
    </div>
  )
}

/** Autre sens courant d'un mot piège (ex. pronto = aussi « prêt »), en une ligne. */
export function OtherSense({ item }: { item: Item }) {
  if (!item.also) return null
  return (
    <div className="other-sense">
      <span className="other-sense-tag">Autre sens</span>
      <b>{item.also.fr}</b>
      {item.also.pt && <span className="other-sense-ex" lang="pt-PT">{item.also.pt}</span>}
    </div>
  )
}

// ---------------- Choix multiples ----------------

export function ChoiceExercise({ ex, locked, onResult, onNoAudio }: { ex: Exercise; locked: boolean; onResult: (r: Result) => void; onNoAudio?: () => void }) {
  const [picked, setPicked] = useState<string | null>(null)
  const say = useSpeak()
  useEffect(() => {
    setPicked(null)
    if (ex.type === 'listen' && ex.audio) {
      const t = setTimeout(() => void say(ex.audio!).catch(() => undefined), 200)
      return () => clearTimeout(t)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ex])

  // Piège pour francophone : pas de « Tu es sûr ? » (on se sent toujours sûr une fois
  // les choix sous les yeux). C'est le choix lui-même qui parle : tomber sur le faux ami
  // = vraie erreur de confiance, corrigée plus fortement (effet d'hypercorrection).
  const isTrap = ex.type === 'trap'
  const choose = (c: string) => {
    if (locked || picked) return
    setPicked(c)
    onResult({ correct: c === ex.answer, given: c, confident: isTrap && !!ex.trap && c === ex.trap ? true : undefined })
  }
  const revealed = !!picked

  const filled = picked && ex.sentence
  return (
    <>
      <div className="ex-label">{TYPE_LABEL[ex.type]}</div>
      <div className="ex-title">{ex.prompt}</div>

      {(ex.type === 'pt2fr' || ex.type === 'trap') && (
        <div className="row" style={{ alignItems: 'center' }}>
          <AudioButton text={ex.item.pt} />
          <div className="prompt-word" lang="pt-PT">
            {ex.item.pt}
          </div>
        </div>
      )}
      {ex.type === 'fr2pt' && <div className="prompt-word">{ex.item.fr}</div>}
      {ex.type === 'listen' && ex.audio && (
        <div className="row" style={{ justifyContent: 'center', gap: 16, margin: '8px 0' }}>
          <AudioButton text={ex.audio} big />
          <AudioButton text={ex.audio} slow />
        </div>
      )}
      {ex.sentence && (
        <div className="card">
          <div className="sentence" lang="pt-PT">
            {ex.sentence.before}
            <span className={`gap${filled ? ' filled' : ''}`}>{filled ? picked : ' '}</span>
            {ex.sentence.after}
          </div>
          <div className="muted" style={{ marginTop: 8 }}>
            {ex.sentence.fr}
          </div>
          {ex.type === 'conj' && ex.item.tense && (
            <>
              <div className="badge soft" style={{ marginTop: 8 }}>{ex.item.tense}</div>
              <TenseHint tense={ex.item.tense} />
            </>
          )}
        </div>
      )}

      <div className="choices" role="group" aria-label="Réponses possibles">
        {ex.choices!.map((c) => {
          let cls = 'choice'
          if (revealed) {
            if (c === ex.answer) cls += ' right'
            else if (c === picked) cls += ' wrong shake'
          } else if (c === picked) cls += ' picked'
          return (
            <HapticTap key={c} onTap={() => choose(c)} disabled={!!picked || locked}>
              <button className={cls} style={{ width: '100%' }} onClick={() => choose(c)} disabled={!!picked || locked} lang={ex.type === 'pt2fr' || ex.type === 'listen' || isTrap ? 'fr' : 'pt-PT'} data-correct={TEST && !picked && c === ex.answer ? 'true' : undefined}>
                {c}
              </button>
            </HapticTap>
          )
        })}
      </div>
      {onNoAudio && !picked && !locked && (
        <div style={{ marginTop: 'auto', paddingTop: 16 }}>
          <button className="btn ghost block" onClick={onNoAudio}>
            Je ne peux pas écouter maintenant
          </button>
        </div>
      )}
    </>
  )
}

// ---------------- Remettre dans l'ordre ----------------

const REDUCED = typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

interface Drag {
  tile: number
  from: 'bank' | 'line'
  /** Place d'origine dans la phrase (si le mot vient de la phrase). */
  origin: number
  /** Le doigt est au-dessus de la phrase. */
  over: boolean
  /** Position d'insertion dans la phrase (sans le mot déplacé). */
  index: number
  w: number
  h: number
  left: number
  top: number
}

/**
 * Construire la phrase. Un toucher ajoute le mot à la fin (ou le retire de la
 * phrase) ; on peut aussi faire glisser un mot au doigt pour l'insérer entre
 * deux mots déjà placés, ou réordonner la phrase sans tout recommencer.
 * Les mots « volent » d'une place à l'autre (technique FLIP).
 */
export function OrderExercise({
  ex,
  locked,
  onResult,
  head,
}: {
  ex: Exercise
  locked: boolean
  onResult: (r: Result) => void
  /** En-tête à la place de « Traduis : … » (repli de « Traduis en portugais »). */
  head?: React.ReactNode
}) {
  const tiles = ex.tiles!
  const [placed, setPlaced] = useState<number[]>([])
  const [checked, setChecked] = useState<boolean | null>(null)
  const [drag, setDrag] = useState<Drag | null>(null)
  const dragRef = useRef<Drag | null>(null)
  const lineRef = useRef<HTMLDivElement>(null)
  const ghostRef = useRef<HTMLDivElement>(null)
  const els = useRef(new Map<string, HTMLElement>())
  const first = useRef(new Map<string, DOMRect>())
  const press = useRef<{ id: number; tile: number; from: 'bank' | 'line'; x: number; y: number; ox: number; oy: number; el: HTMLElement } | null>(null)
  const suppressClick = useRef(false)
  const editable = !locked && checked === null

  useEffect(() => {
    setPlaced([])
    setChecked(null)
    setDrag(null)
    dragRef.current = null
    first.current.clear()
  }, [ex])

  const reg = (key: string) => (el: HTMLElement | null) => {
    if (el) els.current.set(key, el)
    else els.current.delete(key)
  }

  /** « First » du FLIP : positions visibles de toutes les tuiles avant un changement. */
  const snapshot = (overrides: Record<string, DOMRect | undefined> = {}) => {
    const m = new Map<string, DOMRect>()
    els.current.forEach((el, k) => {
      const r = el.getBoundingClientRect()
      if (r.width) m.set(k, r)
    })
    for (const [k, r] of Object.entries(overrides)) if (r) m.set(k, r)
    first.current = m
  }

  // « Last, Invert, Play » : chaque tuile glisse de son ancienne place vers la nouvelle.
  useLayoutEffect(() => {
    const prev = first.current
    if (!prev.size) return
    first.current = new Map()
    if (REDUCED) return
    els.current.forEach((el, k) => {
      const a = prev.get(k)
      if (!a) return
      el.getAnimations().forEach((an) => an.cancel())
      const b = el.getBoundingClientRect()
      if (!b.width) return
      const dx = a.left - b.left
      const dy = a.top - b.top
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return
      const far = Math.hypot(dx, dy) > 120
      el.animate(
        [{ transform: `translate(${dx}px, ${dy}px)${far ? ' scale(1.04)' : ''}` }, { transform: 'none' }],
        { duration: far ? 340 : 240, easing: 'cubic-bezier(0.22, 1.25, 0.4, 1)' },
      )
    })
  })

  const placedRef = useRef(placed)
  placedRef.current = placed

  const lineOrder = (d: Drag | null, list = placedRef.current) => (d && d.from === 'line' ? list.filter((p) => p !== d.tile) : list)

  /** Place définitive d'une tuile de la phrase, sans tenir compte des animations en cours. */
  const layoutRect = (el: HTMLElement | undefined) => {
    const line = lineRef.current
    if (!el || !line || !el.offsetWidth) return undefined
    const l = line.getBoundingClientRect()
    const left = l.left + line.clientLeft + el.offsetLeft
    const top = l.top + line.clientTop + el.offsetTop
    return { left, top, width: el.offsetWidth, height: el.offsetHeight, right: left + el.offsetWidth, bottom: top + el.offsetHeight }
  }

  /** Où insérer le mot si on le lâche en (x, y) ? Stable : rien ne bouge tant qu'on survole la place libre. */
  const indexAt = (x: number, y: number, d: Drag): number => {
    const order = lineOrder(d)
    const pr = d.over ? layoutRect(els.current.get(d.from === 'line' ? 'l' + d.tile : 'ph')) : undefined
    if (pr && x >= pr.left - 4 && x <= pr.right + 4 && y >= pr.top - 6 && y <= pr.bottom + 6) return d.index
    const rects = order.map((t) => layoutRect(els.current.get('l' + t))).filter((r) => !!r)
    if (!rects.length) return 0
    // Rangée la plus proche du doigt, puis premier mot dont le centre est à droite du doigt.
    let best = Infinity
    let rowTop = rects[0].top
    for (const r of rects) {
      const dist = Math.abs(y - (r.top + r.height / 2))
      if (dist < best - 2) {
        best = dist
        rowTop = r.top
      }
    }
    let last = -1
    for (let k = 0; k < rects.length; k++) {
      const r = rects[k]
      if (Math.abs(r.top - rowTop) > 4) continue
      if (x < r.left + r.width / 2) return k
      last = k
    }
    return last + 1
  }

  const isOver = (x: number, y: number) => {
    const r = lineRef.current?.getBoundingClientRect()
    return !!r && x >= r.left - 12 && x <= r.right + 12 && y >= r.top - 28 && y <= r.bottom + 28
  }

  const update = (d: Drag) => {
    snapshot()
    dragRef.current = d
    setDrag(d)
  }

  const moveGhost = (x: number, y: number) => {
    const p = press.current
    const g = ghostRef.current
    const d = dragRef.current
    if (!p || !g || !d) return
    g.style.transform = `translate(${x - p.ox - d.left}px, ${y - p.oy - d.top}px) rotate(-2deg) scale(1.06)`
  }

  const onMove = (e: PointerEvent) => {
    const p = press.current
    if (!p || p.id !== e.pointerId) return
    const d = dragRef.current
    if (!d) {
      if (Math.hypot(e.clientX - p.x, e.clientY - p.y) < 7) return
      // Le mot se décolle : il suit le doigt.
      const r = p.el.getBoundingClientRect()
      const origin = p.from === 'line' ? placedRef.current.indexOf(p.tile) : -1
      const over = isOver(e.clientX, e.clientY)
      suppressClick.current = true
      update({ tile: p.tile, from: p.from, origin, over, index: p.from === 'line' ? origin : placedRef.current.length, w: r.width, h: r.height, left: r.left, top: r.top })
      requestAnimationFrame(() => moveGhost(e.clientX, e.clientY))
      return
    }
    e.preventDefault()
    moveGhost(e.clientX, e.clientY)
    const over = isOver(e.clientX, e.clientY)
    const index = over ? indexAt(e.clientX, e.clientY, d) : d.index
    if (over !== d.over || index !== d.index) update({ ...d, over, index })
  }

  const finish = (e: PointerEvent) => {
    const p = press.current
    if (!p || p.id !== e.pointerId) return
    press.current = null
    window.removeEventListener('pointermove', stableMove)
    window.removeEventListener('pointerup', stableFinish)
    window.removeEventListener('pointercancel', stableFinish)
    const d = dragRef.current
    if (!d) return
    const ghost = ghostRef.current?.getBoundingClientRect()
    const order = lineOrder(d)
    let next: number[]
    let target: string
    if (e.type === 'pointercancel') {
      next = placedRef.current
      target = d.from === 'line' ? 'l' + d.tile : 'b' + d.tile
    } else if (d.over) {
      next = [...order.slice(0, d.index), d.tile, ...order.slice(d.index)]
      target = 'l' + d.tile
    } else {
      // Lâché hors de la phrase : le mot retourne dans la réserve.
      next = order
      target = 'b' + d.tile
    }
    snapshot({ [target]: ghost })
    dragRef.current = null
    setDrag(null)
    setPlaced(next)
    // Le clic qui suit le relâchement ne doit pas compter comme un toucher.
    setTimeout(() => (suppressClick.current = false), 0)
  }

  // Écouteurs posés sur la fenêtre : le glisser continue même si la tuile d'origine change de place.
  const onMoveRef = useRef(onMove)
  const finishRef = useRef(finish)
  onMoveRef.current = onMove
  finishRef.current = finish
  const stableMove = useRef((e: PointerEvent) => onMoveRef.current(e)).current
  const stableFinish = useRef((e: PointerEvent) => finishRef.current(e)).current
  useEffect(
    () => () => {
      window.removeEventListener('pointermove', stableMove)
      window.removeEventListener('pointerup', stableFinish)
      window.removeEventListener('pointercancel', stableFinish)
    },
    [stableMove, stableFinish],
  )

  const onPointerDown = (e: React.PointerEvent<HTMLElement>, tile: number, from: 'bank' | 'line') => {
    if (!editable || press.current || (e.pointerType === 'mouse' && e.button !== 0)) return
    const el = e.currentTarget
    const r = el.getBoundingClientRect()
    press.current = { id: e.pointerId, tile, from, x: e.clientX, y: e.clientY, ox: e.clientX - r.left, oy: e.clientY - r.top, el }
    suppressClick.current = false
    window.addEventListener('pointermove', stableMove, { passive: false })
    window.addEventListener('pointerup', stableFinish)
    window.addEventListener('pointercancel', stableFinish)
  }

  const tapBank = (i: number) => {
    if (suppressClick.current || !editable || placed.includes(i)) return
    snapshot({ ['l' + i]: els.current.get('b' + i)?.getBoundingClientRect() })
    setPlaced([...placed, i])
  }
  const tapLine = (i: number) => {
    if (suppressClick.current || !editable) return
    snapshot({ ['b' + i]: els.current.get('l' + i)?.getBoundingClientRect() })
    setPlaced(placed.filter((p) => p !== i))
  }

  const check = () => {
    const given = placed.map((i) => tiles[i]).join(' ')
    const ok = normalize(given) === normalize(ex.answer)
    setChecked(ok)
    onResult({ correct: ok, given })
  }

  // Phrase affichée pendant le glisser : une place libre apparaît là où le mot tomberait.
  // Si le mot vient de la phrase, c'est sa propre tuile qui devient cette place (elle reste dans la page).
  const order = lineOrder(drag, placed)
  const items: (number | 'ph')[] = [...order]
  if (drag) {
    if (drag.from === 'line') items.splice(drag.over ? drag.index : items.length, 0, drag.tile)
    else if (drag.over) items.splice(drag.index, 0, 'ph')
  }
  const hint = placed.length > 1 && editable && !drag

  return (
    <>
      {head ?? (
        <>
          <div className="ex-label">{TYPE_LABEL.order}</div>
          <div className="ex-title">Traduis : « {ex.item.ex.fr} »</div>
        </>
      )}
      <div
        ref={lineRef}
        className={`answer-line${checked === false ? ' shake' : ''}${drag?.over ? ' drop-over' : ''}${drag ? ' dragging' : ''}`}
        aria-live="polite"
        data-answer={TEST ? ex.answer : undefined}
      >
        {items.map((i) =>
          i === 'ph' ? (
            <span key="ph" ref={reg('ph')} className="tile tile-slot" style={{ width: drag!.w }} aria-hidden="true" />
          ) : drag?.from === 'line' && drag.tile === i ? (
            <span key={'l' + i} ref={reg('l' + i)} className={`tile tile-slot${drag.over ? '' : ' gone'}`} style={{ width: drag.w }} aria-hidden="true" />
          ) : (
            <button key={'l' + i} ref={reg('l' + i)} className="tile drag-tile" onClick={() => tapLine(i)} onPointerDown={(e) => onPointerDown(e, i, 'line')} onContextMenu={(e) => e.preventDefault()}>
              {tiles[i]}
            </button>
          ),
        )}
      </div>
      <div className={`order-hint${hint ? ' show' : ''}`} aria-hidden={!hint}>
        Fais glisser un mot pour l’insérer ailleurs
      </div>
      <div className="tiles">
        {tiles.map((t, i) => {
          const used = placed.includes(i) || drag?.tile === i
          return (
            <button
              key={i}
              ref={reg('b' + i)}
              className={`tile drag-tile${used ? ' used' : ''}`}
              onClick={() => tapBank(i)}
              onPointerDown={used ? undefined : (e) => onPointerDown(e, i, 'bank')}
              onContextMenu={(e) => e.preventDefault()}
              aria-hidden={used}
              tabIndex={used ? -1 : undefined}
            >
              {t}
            </button>
          )
        })}
      </div>
      {drag && (
        <div ref={ghostRef} className="tile tile-ghost" style={{ left: drag.left, top: drag.top, width: drag.w, height: drag.h }} aria-hidden="true">
          {tiles[drag.tile]}
        </div>
      )}
      <div style={{ marginTop: 'auto', paddingTop: 16 }}>
        <button className="btn block" disabled={placed.length !== tiles.length || checked !== null || locked} onClick={check}>
          Vérifier
        </button>
      </div>
    </>
  )
}

// ---------------- Écrire (rare) ----------------

/** Temps imposé à une réponse « presque » : au-delà de 12 s, FSRS la note « Difficile ». */
const NEAR_MS = 13000

const ACCENTS = ['ã', 'õ', 'á', 'à', 'â', 'é', 'ê', 'í', 'ó', 'ô', 'ú', 'ç']

export function TypeExercise({ ex, locked, onResult }: { ex: Exercise; locked: boolean; onResult: (r: Result) => void }) {
  const [value, setValue] = useState('')
  const [done, setDone] = useState(false)
  // Caractères spéciaux rangés derrière un bouton : ils ne s'affichent que si on en a besoin.
  const [accents, setAccents] = useState(false)
  // Indice progressif : une lettre de plus à chaque appui, jamais le mot entier (voir core/hint.ts).
  const [hints, setHints] = useState(0)
  const plan = ex.hint
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => {
    setValue('')
    setDone(false)
    setAccents(false)
    setHints(0)
  }, [ex])
  const check = () => {
    if (!value.trim()) return
    const m = matchAnswer(value, ex.accepted, ex.others, ex.near)
    setDone(true)
    // « Presque » : compté juste, mais noté « Difficile » pour revoir le mot attendu plus tôt.
    const slow = m.quality === 'near' || (m.ok && hints > 0)
    onResult({ correct: m.ok, given: value, quality: m.quality, near: m.near, ...(slow ? { ms: NEAR_MS } : {}), ...(hints ? { hints } : {}) })
  }
  const giveUp = () => {
    setDone(true)
    onResult({ correct: false, gaveUp: true, ...(hints ? { hints } : {}) })
  }
  const cells = plan && hints > 0 ? plan.steps[Math.min(hints, plan.max) - 1] : null
  return (
    <>
      <div className="ex-label">{TYPE_LABEL.type}</div>
      <div className="ex-title">{ex.prompt}</div>
      <div className="prompt-word" style={{ marginBottom: cells ? 8 : 16 }}>
        {ex.item.fr}
      </div>
      {cells && (
        <div className="hint-pattern" lang="pt-PT" aria-label={`Indice : ${hintText(cells)}`} data-hint={TEST ? hintText(cells) : undefined}>
          {cells.map((c, i) =>
            !c.letter && c.shown && !/\p{L}/u.test(c.ch) ? (
              <span key={`${hints}-${i}`} className={c.ch === ' ' ? 'hint-gap' : 'hint-sep'} aria-hidden="true">
                {c.ch === ' ' ? '' : c.ch}
              </span>
            ) : (
              <span key={`${hints}-${i}`} className={`hint-cell${c.shown ? ' on' : ''}${c.letter ? '' : ' fixed'}`} aria-hidden="true">
                {c.shown ? c.ch : ''}
              </span>
            ),
          )}
        </div>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault()
          check()
        }}
      >
        <input
          ref={ref}
          className="text-input"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="Ta réponse en portugais"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          lang="pt-PT"
          disabled={done || locked}
          aria-label="Ta réponse en portugais"
          data-answer={TEST ? ex.item.pt : undefined}
        />
        <button
          type="button"
          className="accent-toggle"
          aria-expanded={accents}
          onClick={() => {
            setAccents((o) => !o)
            ref.current?.focus()
          }}
          disabled={done || locked}
        >
          Caractères spéciaux <span aria-hidden="true">{accents ? '▴' : '▾'}</span>
        </button>
        {accents && (
        <div className="accent-keys">
          {ACCENTS.map((a) => (
            <button
              type="button"
              key={a}
              onClick={() => {
                setValue((v) => v + a)
                ref.current?.focus()
              }}
              disabled={done || locked}
            >
              {a}
            </button>
          ))}
        </div>
        )}
      </form>
      <div className="row type-help">
        {plan && plan.max > 0 && (
          <button
            type="button"
            className="btn ghost small"
            disabled={done || locked || hints >= plan.max}
            onClick={() => {
              setHints((h) => Math.min(h + 1, plan.max))
              ref.current?.focus()
            }}
            aria-label={`Indice, une lettre (${plan.max - hints} restant${plan.max - hints > 1 ? 's' : ''})`}
          >
            Indice
            <span className="hint-dots" aria-hidden="true">
              {Array.from({ length: plan.max }, (_, i) => (
                <i key={i} className={i < hints ? 'used' : ''} />
              ))}
            </span>
          </button>
        )}
        <button type="button" className="btn ghost small" disabled={done || locked} onClick={giveUp}>
          Je ne sais pas
        </button>
      </div>
      <div style={{ marginTop: 'auto', paddingTop: 16 }}>
        <button className="btn block" disabled={!value.trim() || done || locked} onClick={check}>
          Vérifier
        </button>
      </div>
    </>
  )
}

// ---------------- Parler ----------------

type SpeakPhase = 'idle' | 'listening' | 'recording' | 'recorded' | 'result'

export function SpeakExercise({
  ex,
  locked,
  onResult,
  onSkip,
  showWord,
}: {
  ex: Exercise
  locked: boolean
  onResult: (r: Result) => void
  onSkip: () => void
  /** Afficher le mot portugais (mot récent) ou seulement le français. */
  showWord: boolean
}) {
  const [phase, setPhase] = useState<SpeakPhase>('idle')
  const [hint, setHint] = useState(showWord)
  const [fallback, setFallback] = useState<string | null>(sttSupported() ? null : 'Ton navigateur ne propose pas la reconnaissance vocale.')
  const [recUrl, setRecUrl] = useState<string | null>(null)
  const recorder = useRef<{ stop: () => Promise<string> } | null>(null)
  /** Ce que la reconnaissance a compris au premier essai raté (on laisse réessayer une fois). */
  const [misheard, setMisheard] = useState<string | null>(null)
  /** La reconnaissance peut être relancée (échec passager, pas un refus ni une absence). */
  const [canRetry, setCanRetry] = useState(false)
  const [live, setLive] = useState('')

  useEffect(() => {
    setPhase('idle')
    setHint(showWord)
    setRecUrl(null)
    setMisheard(null)
    return () => cancelListening()
  }, [ex, showWord])

  const listen = async () => {
    setPhase('listening')
    setFallback(null)
    setLive('')
    // Validé dès que le bon mot est reconnu ; sinon on laisse le temps (pauses comprises) jusqu'à « Envoyer ».
    const out = await listenOnce({ manual: true, timeoutMs: 60000, onText: setLive, accept: (t) => compareSpeech(t, ex.accepted).score >= 1 })
    if (out.kind === 'result') {
      // On montre l'hypothèse de la dictée la plus proche du mot attendu (pai / país…).
      out.transcripts = biasTranscripts(out.transcripts, ex.accepted)
      const res = compareSpeech(out.transcripts, ex.accepted)
      // La dictée se trompe souvent sur un mot isolé : un premier raté donne droit à un second essai.
      if (!res.ok && misheard === null) {
        setMisheard(out.transcripts[0] ?? '')
        setPhase('idle')
        return
      }
      setPhase('result')
      onResult({ correct: res.ok, given: out.transcripts[0], speech: res })
      return
    }
    setPhase('idle')
    setCanRetry(out.kind === 'nothing' || out.kind === 'timeout' || out.kind === 'error')
    if (out.kind === 'nothing') setFallback('Je n’ai rien entendu. Réessaie, ou enregistre-toi ci-dessous.')
    else if (out.kind === 'timeout')
      setFallback('Je n’ai rien reçu. Enregistre-toi ci-dessous.')
    else if (out.kind === 'offline')
      setFallback('Pas de réseau. Enregistre-toi ci-dessous.')
    else if (out.kind === 'denied')
      setFallback('Micro ou dictée refusés. Active la dictée (Réglages > Général > Clavier) et autorise le micro, ou utilise l’enregistrement.')
    else setFallback('Enregistre-toi ci-dessous.')
  }

  const record = async () => {
    try {
      recorder.current = await startRecording()
      setPhase('recording')
    } catch {
      setFallback('Impossible d’accéder au micro. Tu peux passer cet exercice.')
    }
  }
  const stopRecord = async () => {
    if (!recorder.current) return
    const url = await recorder.current.stop()
    recorder.current = null
    setRecUrl(url)
    setPhase('recorded')
  }

  return (
    <>
      <div className="ex-label">{TYPE_LABEL.speak}</div>
      <div className="ex-title">Dis en portugais :</div>
      <div className="prompt-word">{ex.item.fr}</div>
      <div style={{ minHeight: 48, marginTop: 8 }}>
        {hint ? (
          <div className="row">
            <span style={{ fontSize: 22, fontWeight: 800 }} lang="pt-PT">
              {ex.item.pt}
            </span>
            <AudioButton text={ex.item.pt} />
          </div>
        ) : (
          <button className="btn ghost small" onClick={() => setHint(true)}>
            Voir le mot
          </button>
        )}
      </div>

      {!fallback && (
        <>
          <button
            className={`mic${phase === 'listening' ? ' on' : ''}`}
            onClick={phase === 'listening' ? stopListening : listen}
            disabled={(phase !== 'idle' && phase !== 'listening') || locked}
            aria-label={phase === 'listening' ? 'Envoyer' : 'Parler'}
          >
            {phase === 'listening' ? '■' : <IconMic />}
          </button>
          <p className="muted small" style={{ textAlign: 'center' }}>
            {phase === 'listening'
              ? live
                ? `« ${live} » : touche ■ pour envoyer`
                : 'Je t’écoute… prends ton temps, puis touche ■ pour envoyer'
              : misheard !== null
                ? `J’ai compris « ${misheard} ». Réessaie une fois, en articulant.`
                : 'Touche le micro puis parle'}
          </p>
        </>
      )}

      {fallback && (
        <div className="stack" style={{ marginTop: 8 }}>
          <div className="notice">{fallback}</div>
          {canRetry && sttSupported() && phase !== 'recording' && (
            <button className="btn ghost small" onClick={listen} disabled={locked}>
              Réessayer avec le micro
            </button>
          )}
          {recorderSupported() ? (
            <>
              <p className="small muted" style={{ margin: 0 }}>
                Enregistre-toi, puis compare avec le modèle.
              </p>
              <div className="row" style={{ justifyContent: 'center' }}>
                {phase !== 'recording' ? (
                  <button className="mic" onClick={record} disabled={locked} aria-label="Enregistrer ma voix">
                    <IconMic />
                  </button>
                ) : (
                  <button className="mic on" onClick={stopRecord} aria-label="Arrêter l’enregistrement">
                    ■
                  </button>
                )}
              </div>
              {recUrl && (
                <div className="row" style={{ justifyContent: 'center', gap: 10 }}>
                  <button className="audio-btn" onClick={() => void new Audio(recUrl).play()}>
                    <IconPlay /> Ma voix
                  </button>
                  <AudioButton text={ex.item.pt} label="Modèle" />
                </div>
              )}
              {phase === 'recorded' && !locked && (
                <div className="row" style={{ gap: 10 }}>
                  <button className="btn coral" style={{ flex: 1 }} onClick={() => onResult({ correct: false, selfAssessed: true })}>
                    Pas encore
                  </button>
                  <button className="btn mint" style={{ flex: 1 }} onClick={() => onResult({ correct: true, selfAssessed: true })}>
                    Ça ressemble
                  </button>
                </div>
              )}
            </>
          ) : null}
          {sttSupported() && phase === 'idle' && (
            <button className="btn ghost small" onClick={() => setFallback(null)}>
              Réessayer la reconnaissance vocale
            </button>
          )}
        </div>
      )}

      <div style={{ marginTop: 'auto', paddingTop: 16 }}>
        {!locked && (
          <button className="btn ghost block" onClick={onSkip}>
            Je ne peux pas parler maintenant
          </button>
        )}
      </div>
    </>
  )
}

// ---------------- Associer ----------------

export function MatchExercise({ items, onDone }: { items: Item[]; onDone: (errors: Map<string, number>) => void }) {
  const rng = useMemo(() => mulberry32(items.map((i) => i.id).join('').length * 7919 + items.length), [items])
  const left = useMemo(() => shuffle(items, rng), [items, rng])
  const right = useMemo(() => shuffle(items, rng), [items, rng])
  const [selL, setSelL] = useState<string | null>(null)
  const [selR, setSelR] = useState<string | null>(null)
  const [gone, setGone] = useState<Set<string>>(new Set())
  const [wrong, setWrong] = useState<string | null>(null)
  const errors = useRef(new Map<string, number>())
  const { settings } = useApp()
  // Le son part dans le toucher lui-même (iPhone refuse de jouer un son plus tard).
  const pairSound = (l: string | null, r: string | null) => {
    if (l && r && l === r) {
      if (settings.sound) sfx.pair(gone.size)
      if (settings.haptics) haptic('pair')
    } else if (settings.haptics) haptic(l && r ? 'mismatch' : 'tap')
  }
  const tapL = (id: string) => {
    if (wrong) return
    pairSound(id, selR)
    setSelL(id)
  }
  const tapR = (id: string) => {
    if (wrong) return
    pairSound(selL, id)
    setSelR(id)
  }

  useEffect(() => {
    if (!selL || !selR) return
    if (selL === selR) {
      const next = new Set(gone).add(selL)
      setGone(next)
      setSelL(null)
      setSelR(null)
      if (next.size === items.length) setTimeout(() => onDone(errors.current), 250)
    } else {
      errors.current.set(selL, (errors.current.get(selL) ?? 0) + 1)
      setWrong(selL + '|' + selR)
      setTimeout(() => {
        setWrong(null)
        setSelL(null)
        setSelR(null)
      }, 350)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selL, selR])

  const cls = (id: string, side: 'l' | 'r') => {
    let c = 'choice'
    if (gone.has(id)) c += ' right gone'
    else if ((side === 'l' ? selL : selR) === id) c += wrong ? ' wrong shake' : ' selected'
    return c
  }

  return (
    <>
      <div className="ex-label">Associer</div>
      <div className="ex-title">Relie chaque mot à sa traduction</div>
      <div className="match-grid">
        <div className="stack">
          {left.map((i) => (
            <HapticTap key={i.id} onTap={() => tapL(i.id)} disabled={gone.has(i.id)}>
              <button className={cls(i.id, 'l')} onClick={() => tapL(i.id)} lang="pt-PT" style={{ width: '100%' }}>
                {i.pt}
              </button>
            </HapticTap>
          ))}
        </div>
        <div className="stack">
          {right.map((i) => (
            <HapticTap key={i.id} onTap={() => tapR(i.id)} disabled={gone.has(i.id)}>
              <button className={cls(i.id, 'r')} onClick={() => tapR(i.id)} style={{ width: '100%' }}>
                {i.fr}
              </button>
            </HapticTap>
          ))}
        </div>
      </div>
    </>
  )
}

// ---------------- Feuille de résultat ----------------

const PRAISE = ['Bien joué !', 'Exato !', 'Muito bem !', 'Parfait !', 'Isso mesmo !', 'Top !']

/** Mot du cours correspondant à une mauvaise réponse choisie dans un QCM (pour expliquer le piège). */
export function chosenItem(ex: Exercise, given: string | undefined, pool: Item[]): Item | undefined {
  if (!given || given === ex.answer) return undefined
  if (ex.type === 'pt2fr' || ex.type === 'listen') return pool.find((i) => i.fr === given && i.id !== ex.item.id)
  if (ex.type === 'fr2pt') return pool.find((i) => i.pt === given && i.id !== ex.item.id)
  if (ex.type === 'cloze') return pool.find((i) => !!i.cloze && normalize(i.cloze) === normalize(given) && i.id !== ex.item.id)
  return undefined
}

export function FeedbackSheet({
  ex,
  result,
  onNext,
  onEasy,
  onUndo,
  chosen,
  hard,
}: {
  ex: Exercise
  result: Result
  /** Mot difficile : en cas d'erreur, Sardi propose une astuce pour le retenir. */
  hard?: boolean
  onNext: () => void
  onEasy?: (id: string, easy: boolean) => void
  /** Efface la réponse fausse (erreur de manip, micro qui a mal compris). */
  onUndo?: () => Promise<void>
  /** Mauvaise réponse choisie (QCM) : on montre ce qu'elle veut dire, pour que l'erreur apprenne quelque chose. */
  chosen?: Item
}) {
  const praise = useMemo(() => PRAISE[Math.floor(Math.random() * PRAISE.length)], [])
  const btn = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    btn.current?.focus()
  }, [])
  const ok = result.correct
  const [easy, setEasyState] = useState(false)
  const [undone, setUndone] = useState(false)
  const toggleEasy = () => {
    void setEasy(ex.item.id, !easy)
    onEasy?.(ex.item.id, !easy)
    setEasyState(!easy)
  }
  const showPt = ex.type === 'pt2fr' ? ex.item.pt : ex.type === 'cloze' || ex.type === 'conj' || ex.type === 'order' ? ex.item.ex.pt : ex.item.pt
  return (
    <div className={`sheet ${ok ? 'ok' : 'ko'}`} role="status" aria-live="assertive">
      <div className="sheet-inner">
        <div className="row spread">
          <h3>
          {ok ? <Lottie name="star" size={46} className="sheet-icon" /> : <Drawn name="ko" size={46} className="sheet-icon ko pop" />}
          {ok
            ? result.quality === 'near'
              ? 'Presque !'
              : result.phrase?.tiles
                ? 'Phrase remise dans l’ordre'
                : result.hints
                ? result.hints > 1
                  ? 'Trouvé avec des indices'
                  : 'Trouvé avec un indice'
                : praise
            : result.confident
              ? 'Piège classique !'
              : result.selfAssessed || result.gaveUp
                ? 'Il reviendra bientôt'
                : 'Pas tout à fait'}
        </h3>
          <TutorButton context={`${itemContext(ex.item, 'Correction d’un exercice')}\nRéponse attendue : ${ex.answer}\n${result.phrase ? `Phrase à traduire : ${result.phrase.src.fr}\nTraduction possible : ${result.phrase.src.pt}\n` : ''}Réponse de l’élève : ${result.given ?? '(choix)'} (${result.quality === 'near' ? 'proche du sens, pas le mot attendu' : ok ? 'juste' : 'fausse'})`} label="Pourquoi ?" />
        </div>
        {ok && result.quality === 'near' && (
          <div>
            On dit plutôt <b lang="pt-PT">{ex.answer}</b>
            <div className="small">
              Tu as écrit : <span lang="pt-PT">{result.near ?? result.given}</span>
            </div>
          </div>
        )}
        {ok && (result.quality === 'accents' || result.quality === 'typo') && (
          <div>
            {result.quality === 'accents' ? 'Compté juste, attention aux accents' : 'Compté juste, petite faute'} : <b lang="pt-PT">{ex.answer}</b>
            {result.given && <div className="small">Tu as écrit : {result.given}</div>}
          </div>
        )}
        {result.speech && (
          <div style={{ marginBottom: 4 }}>
            <div className="small">J’ai compris : « {result.given} »</div>
            <div style={{ fontSize: 19, marginTop: 2 }} lang="pt-PT">
              {result.speech.words.map((w, i) => (
                <span key={i} className={w.found ? 'word-ok' : 'word-ko'}>
                  {w.word}{' '}
                </span>
              ))}
            </div>
            <div className="small">
              {result.speech.ok
                ? 'Tous les mots ont été reconnus.'
                : 'Les mots soulignés n’ont pas été reconnus. Réécoute le modèle.'}
            </div>
          </div>
        )}
        {ex.type === 'listen' && (
          <div className="row" style={{ gap: 8, alignItems: 'center' }}>
            <AudioButton text={ex.item.pt} />
            <div>
              C’était <b lang="pt-PT">{ex.item.pt}</b> : « {ex.item.fr} »
            </div>
          </div>
        )}
        {result.phrase && <PhraseCorrection fb={result.phrase} ok={ok} />}
        {!ok && !result.speech && ex.type !== 'listen' && ex.type !== 'phrase' && (
          <div>
            Bonne réponse : <b lang="pt-PT">{ex.answer}</b>
          </div>
        )}
        {!ok && hard && <MnemoTip key={ex.item.id} item={ex.item} />}
        {(ex.type === 'pt2fr' || ex.type === 'listen') && <OtherSense item={ex.item} />}
        {!ok && ex.type === 'trap' && ex.item.note && (
          <div className={`note faux-ami${result.confident ? ' strong' : ''}`}><Drawn name="warning" className="ic" />{ex.item.note}</div>
        )}
        {!ok && chosen && (
          <div className="row chosen-note" style={{ gap: 8, alignItems: 'center' }}>
            <AudioButton text={chosen.pt} />
            <div className="small">
              Tu as choisi <b lang="pt-PT">{chosen.pt}</b> : ça veut dire « {chosen.fr} ».
            </div>
          </div>
        )}
        {ex.type === 'phrase' ? (
          <div className="small phrase-word">
            Le mot révisé : <b lang="pt-PT">{ex.item.pt}</b> : {ex.item.fr}
          </div>
        ) : (
        <div className="row" style={{ marginTop: 8, gap: 8, alignItems: 'center' }}>
          <AudioButton text={showPt} />
          <div>
            <PtText text={showPt} style={{ fontWeight: 700, display: 'block' }} />
            <div className="small">{showPt === ex.item.pt ? ex.item.fr : ex.item.ex.fr}</div>
            {showPt !== ex.item.pt && <SentenceVerbs text={showPt} prefer={verbOf(ex.item)} />}
          </div>
        </div>
        )}
        {!ok && onUndo && (
          <button className="linkish small" disabled={undone} onClick={() => void onUndo().then(() => setUndone(true))}>
            {undone ? 'Pas compté' : ex.type === 'phrase' ? 'Sardi s’est trompée ? Ne pas compter' : result.speech ? 'Le micro m’a mal compris ? Ne pas compter' : 'Erreur de manip ? Ne pas compter'}
          </button>
        )}
        {ok && (
          <button className="linkish small" onClick={toggleEasy}>
            {easy ? 'Écarté : il ne reviendra plus (annuler)' : 'Trop facile ? Ne plus me proposer ce mot'}
          </button>
        )}
      </div>
      <div className="sheet-foot">
        <button ref={btn} className={`btn block ${ok ? 'mint' : 'coral'}`} data-nosfx onClick={onNext}>
          Continuer
        </button>
      </div>
    </div>
  )
}

export function Burst() {
  const colors = ['var(--mint)', 'var(--sun)', 'var(--blue)', 'var(--coral)', 'var(--violet)']
  const parts = useMemo(
    () =>
      Array.from({ length: 16 }, (_, i) => ({
        dx: `${Math.round((Math.random() - 0.5) * 320)}px`,
        dy: `${Math.round(-80 - Math.random() * 260)}px`,
        rot: `${Math.round(Math.random() * 540)}deg`,
        color: colors[i % colors.length],
      })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )
  return (
    <div className="burst" aria-hidden>
      {parts.map((p, i) => (
        <i key={i} style={{ background: p.color, ['--dx' as string]: p.dx, ['--dy' as string]: p.dy, ['--rot' as string]: p.rot }} />
      ))}
    </div>
  )
}

/** Description du mot affiché, envoyée au robot comme contexte. */
export function itemContext(item: Item, where: string): string {
  return [
    `${where}.`,
    `Mot : « ${item.pt} » = « ${item.fr} » (${item.kind}, niveau ${item.level}).`,
    item.alt?.length ? `Synonymes acceptés : ${item.alt.join(', ')}.` : '',
    item.tense ? `Temps : ${item.tense}.` : '',
    `Exemple : « ${item.ex.pt} » = « ${item.ex.fr} ».`,
    item.note ? `Note : ${item.note}` : '',
    item.also ? `Autre sens courant : ${item.also.fr}${item.also.pt ? ` (${item.also.pt})` : ''}` : '',
  ]
    .filter(Boolean)
    .join('\n')
}

// ---------------- Dis-le, puis vérifie ----------------

export function SayExercise({ ex, locked, onResult, onNoVoice }: { ex: Exercise; locked: boolean; onResult: (r: Result) => void; onNoVoice?: () => void }) {
  const say = useSpeak()
  const [shown, setShown] = useState(false)
  // Chrono arrêté quand on touche « Voir la réponse » : le temps de lire la réponse ne compte pas.
  const startedAt = useRef(Date.now())
  const thinkMs = useRef<number | undefined>(undefined)
  useEffect(() => {
    setShown(false)
    startedAt.current = Date.now()
    thinkMs.current = undefined
  }, [ex])
  const reveal = () => {
    // Au moins 2,5 s : une auto-évaluation ne donne jamais « Facile » au moteur (seule une réponse
    // écrite, vérifiée par l'app, le peut).
    thinkMs.current = Math.max(2500, Date.now() - startedAt.current)
    setShown(true)
    void say(ex.item.pt).catch(() => undefined)
  }
  return (
    <>
      <div className="ex-label">{ex.image ? TYPE_LABEL.image : TYPE_LABEL.say}</div>
      <div className="ex-title">{ex.image ? 'Qu’est-ce que c’est, en portugais ?' : 'Comment dit-on en portugais ?'}</div>
      {ex.image ? (
        <div className="prompt-image" role="img" aria-label="Image à nommer">
          <Picture id={ex.item.id} size={150} />
        </div>
      ) : (
        <div className="prompt-word">{ex.item.fr}</div>
      )}
      {!shown ? (
        <>
          <p className="muted small">Cherche-le avant de regarder.</p>
          <button className="btn block" style={{ marginTop: 'auto' }} onClick={reveal}>
            Voir la réponse
          </button>
          {onNoVoice && !locked && (
            <button className="btn ghost block" style={{ marginTop: 8 }} onClick={onNoVoice}>
              Je ne peux pas parler maintenant
            </button>
          )}
        </>
      ) : (
        <>
          <div className="card" style={{ marginTop: 8 }}>
            <div className="row" style={{ gap: 8 }}>
              <span style={{ fontSize: 24, fontWeight: 800 }} lang="pt-PT">
                {ex.item.pt}
              </span>
              <AudioPair text={ex.item.pt} />
            </div>
            {ex.image && <div className="small">{ex.item.fr}</div>}
            {ex.item.alt?.length ? <div className="small muted">Aussi : {ex.item.alt.join(', ')}</div> : null}
            <PtText text={ex.item.ex.pt} style={{ display: 'block', marginTop: 8, fontWeight: 600 }} />
            <div className="small muted">{ex.item.ex.fr}</div>
          </div>
          <div className="ex-title" style={{ marginTop: 12 }}>
            Est-ce que tu le savais ?
          </div>
          <div className="choices say-grade">
            <button className="choice" disabled={locked} data-correct={TEST ? 'true' : undefined} onClick={() => onResult({ correct: true, given: 'je savais', selfAssessed: true, ms: thinkMs.current })}>
              <Drawn name="ok" className="ic" />Oui
            </button>
            <button className="choice" disabled={locked} onClick={() => onResult({ correct: true, given: 'presque', selfAssessed: true, ms: 15000 })}>
              <Drawn name="almost" className="ic" />Presque
            </button>
            <button className="choice" disabled={locked} onClick={() => onResult({ correct: false, given: 'raté', selfAssessed: true, ms: thinkMs.current })}>
              <Drawn name="ko" className="ic" />Non
            </button>
          </div>
        </>
      )}
    </>
  )
}

/** Les notes « Faux ami » sont affichées en avertissement. */
export function isFalseFriend(note?: string): boolean {
  return !!note && /^faux ami/i.test(note)
}
