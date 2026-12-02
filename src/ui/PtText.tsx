import { useState } from 'react'
import { glossOf, splitWords } from '../core/gloss'

/** Texte portugais dont chaque mot est touchable pour voir sa traduction. */
export function PtText({ text, className, style }: { text: string; className?: string; style?: React.CSSProperties }) {
  const [sel, setSel] = useState<number | null>(null)
  const parts = splitWords(text)
  const chosen = sel !== null ? parts[sel] : null
  const g = chosen ? glossOf(chosen.t) : null
  return (
    <span className={className} style={style}>
      <span lang="pt-PT">
        {parts.map((p, i) =>
          p.word ? (
            <span
              key={i}
              role="button"
              tabIndex={0}
              className={`gw${sel === i ? ' on' : ''}`}
              onClick={(e) => {
                e.stopPropagation()
                setSel(sel === i ? null : i)
              }}
            >
              {p.t}
            </span>
          ) : (
            <span key={i}>{p.t}</span>
          ),
        )}
      </span>
      {chosen && (
        <span className="gloss-pop" role="status">
          <b lang="pt-PT">{chosen.t}</b> : {g ?? '—'}
        </span>
      )}
    </span>
  )
}
