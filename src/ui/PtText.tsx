import { useState } from 'react'
import { glossOf, splitWords } from '../core/gloss'
import { cliticHint, findVerbs, verbData, verbGloss } from '../core/verbs'
import { VerbTable } from './Verbs'

/** Texte portugais dont chaque mot est touchable pour voir sa traduction. */
export function PtText({ text, className, style }: { text: string; className?: string; style?: React.CSSProperties }) {
  const [sel, setSel] = useState<number | null>(null)
  const [table, setTable] = useState(false)
  const parts = splitWords(text)
  const chosen = sel !== null ? parts[sel] : null
  const vh = chosen ? findVerbs(chosen.t)[0] : undefined
  // Le glossaire (sens dans la phrase), sinon la forme conjuguée (« levei » → « j'ai emporté »).
  const g = chosen ? glossOf(chosen.t) ?? (vh ? verbGloss(vh) : null) : null
  const vinfo = vh && vh.cells.length ? ` (verbe ${vh.verb.inf}, ${vh.cells[0][0].split(' (')[0].toLowerCase()}, ${verbData().persons[vh.cells[0][1]]})` : vh ? ` (verbe ${vh.verb.inf}, infinitif)` : ''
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
                setTable(false)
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
          {vinfo && <span className="muted">{vinfo}</span>}
          {cliticHint(chosen.t) && <span className="small clitic-hint">{cliticHint(chosen.t)}</span>}
          {vh && (
            <button
              type="button"
              className="tr-btn"
              aria-expanded={table}
              onClick={(e) => {
                e.stopPropagation()
                setTable((o) => !o)
              }}
            >
              {table ? 'Cacher la conjugaison' : `Toute la conjugaison de ${vh.verb.inf}`}
            </button>
          )}
        </span>
      )}
      {chosen && vh && table && (
        <span className="gloss-table" onClick={(e) => e.stopPropagation()}>
          <VerbTable hit={vh} compact />
        </span>
      )}
    </span>
  )
}
