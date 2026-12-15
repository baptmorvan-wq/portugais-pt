// Bouton à garder appuyé : la même phrase en français, avec les mêmes couleurs que le portugais
// (repère de temps, verbe). On relâche : la phrase revient en portugais.
import { useState } from 'react'

/** « [[Ontem]] **fizeste** o jantar? » : repère et verbe colorés, le reste tel quel. */
export function QaLine({ text, lang }: { text: string; lang: 'pt-PT' | 'fr' }) {
  const parts = text.split(/(\[\[[^\]]+\]\]|\*\*[^*]+\*\*)/).filter(Boolean)
  return (
    <span lang={lang}>
      {parts.map((p, i) =>
        p.startsWith('[[') ? (
          <span key={i} className="qa-when">
            {p.slice(2, -2)}
          </span>
        ) : p.startsWith('**') ? (
          <b key={i} className="qa-verb">
            {p.slice(2, -2)}
          </b>
        ) : (
          p
        ),
      )}
    </span>
  )
}

/** Vrai tant que le bouton est tenu (doigt, souris ou clavier). */
export function useHold() {
  const [held, setHeld] = useState(false)
  const on = () => setHeld(true)
  const off = () => setHeld(false)
  const props = {
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault()
      e.currentTarget.setPointerCapture?.(e.pointerId)
      on()
    },
    onPointerUp: off,
    onPointerCancel: off,
    onLostPointerCapture: off,
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault()
        on()
      }
    },
    onKeyUp: off,
    onBlur: off,
  }
  return [held, props] as const
}

export function HoldFrButton({ held, props }: { held: boolean; props: ReturnType<typeof useHold>[1] }) {
  return (
    <button type="button" className={`hold-fr${held ? ' on' : ''}`} aria-pressed={held} aria-label="Garder appuyé pour voir en français" {...props}>
      FR
    </button>
  )
}
