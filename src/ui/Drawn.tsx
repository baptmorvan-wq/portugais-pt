import type { CSSProperties } from 'react'
import { DRAWN, PICTURES, type DrawnName } from './drawn-data'

/**
 * Dessins de Fala, tracés à l'encre (scripts/gen_drawn.mjs) : remplacent tous les emojis.
 * Le trait prend la couleur du texte (currentColor), les aplats suivent le thème (--d-*).
 */
export function Drawn({ name, size = 24, className = '', style, title }: { name: DrawnName; size?: number; className?: string; style?: CSSProperties; title?: string }) {
  return (
    <svg
      className={`drawn d-${name} ${className}`}
      viewBox="0 0 48 48"
      width={size}
      height={size}
      style={style}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      dangerouslySetInnerHTML={{ __html: DRAWN[name] }}
    />
  )
}

/** Image dessinée d'un mot (« Nomme l'image »). */
export function Picture({ id, size = 120 }: { id: string; size?: number }) {
  const html = PICTURES[id]
  if (!html) return null
  return <svg className="drawn picture" viewBox="0 0 48 48" width={size} height={size} aria-hidden dangerouslySetInnerHTML={{ __html: html }} />
}

export type { DrawnName }
