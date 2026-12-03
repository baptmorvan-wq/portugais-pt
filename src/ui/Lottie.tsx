import { useEffect, useRef } from 'react'
import { useApp } from './context'

/** Animations Lottie disponibles (emoji animés Noto de Google, licence CC BY 4.0). */
export type AnimName = 'fire' | 'star' | 'trophy' | 'party'

const GLYPH: Record<AnimName, string> = { fire: '🔥', star: '⭐', trophy: '🏆', party: '🎉' }

type Player = typeof import('lottie-web/build/player/lottie_light').default
let player: Promise<Player> | null = null
const cache = new Map<AnimName, Promise<unknown>>()

function loadPlayer() {
  player ??= import('lottie-web/build/player/lottie_light').then((m) => m.default)
  return player
}

function loadData(name: AnimName) {
  if (!cache.has(name)) cache.set(name, fetch(`${import.meta.env.BASE_URL}anim/${name}.json`).then((r) => (r.ok ? r.json() : Promise.reject(r.status))))
  return cache.get(name)!
}

/** Précharge une animation pour qu'elle démarre sans délai au bon moment. */
export function preloadAnim(...names: AnimName[]) {
  void loadPlayer().catch(() => undefined)
  names.forEach((n) => void loadData(n).catch(() => undefined))
}

const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * Joue une animation une fois (ou en boucle). Sans animations (réglage ou préférence
 * système), ou si le chargement échoue, affiche l'emoji fixe à la place.
 */
export function Lottie({ name, size = 48, loop = false, className = '' }: { name: AnimName; size?: number; loop?: boolean; className?: string }) {
  const { settings } = useApp()
  const box = useRef<HTMLSpanElement>(null)
  const still = !settings.animations || reduced()

  useEffect(() => {
    const el = box.current
    if (!el || still) return
    let anim: { destroy: () => void } | null = null
    let dead = false
    Promise.all([loadPlayer(), loadData(name)])
      .then(([lottie, data]) => {
        if (dead) return
        el.textContent = ''
        anim = lottie.loadAnimation({ container: el, renderer: 'svg', loop, autoplay: true, animationData: data })
      })
      .catch(() => undefined)
    return () => {
      dead = true
      anim?.destroy()
    }
  }, [name, loop, still])

  return (
    <span ref={box} className={`lottie ${className}`} style={{ width: size, height: size, fontSize: size * 0.72 }} aria-hidden>
      {GLYPH[name]}
    </span>
  )
}
