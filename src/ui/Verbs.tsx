import type { Item } from '../core/types'
import { findVerbs, verbData, type VerbHit } from '../core/verbs'

const SHORT: Record<string, string> = {
  'Présent': 'présent',
  'Passé (pretérito perfeito)': 'passé',
  'Imparfait': 'imparfait',
  'Futur': 'futur',
  'Conditionnel': 'conditionnel',
}

function describe(h: VerbHit): string {
  const { persons } = verbData()
  if (!h.cells.length) return 'infinitif'
  const [t, p] = h.cells[0]
  return `${SHORT[t] ?? t}, ${persons[p]}`
}

export function VerbTable({ hit }: { hit: VerbHit }) {
  const { tenses, persons } = verbData()
  const v = hit.verb
  const used = (t: string, p: number) => hit.cells.some(([ct, cp]) => ct === t && cp === p)
  return (
    <div className="verb-table">
      <div className="verb-meta">
        <span className={`badge ${v.kind === 'irrégulier' ? 'mastery-court' : 'mastery-maitrise'}`}>{v.kind}</span>
        <span className="small muted">groupe {v.group}</span>
      </div>
      {v.note && <div className="small muted" style={{ marginTop: 4 }}>{v.note}</div>}
      {v.refl && <div className="small muted" style={{ marginTop: 4 }}>Verbe pronominal : levanto-me, levantas-te, levanta-se…</div>}
      <div className="tense-grid">
        {tenses.map((t) => (
          <div key={t} className="tense">
            <div className="tense-name">{t}</div>
            {v.tenses[t]?.map((f, p) => (
              <div key={p} className={`conj-row${used(t, p) ? ' used' : ''}`}>
                <span className="pers">{persons[p].split(' / ')[0]}</span> <b lang="pt-PT">{f}</b>
              </div>
            ))}
          </div>
        ))}
      </div>
      <div className="small muted" style={{ marginTop: 6 }}>
        À l’oral, le futur se dit surtout avec ir + infinitif : vou {v.inf}, vais {v.inf}…
      </div>
    </div>
  )
}

/** Verbes conjugués d'une phrase, avec leur conjugaison dépliable. */
export function SentenceVerbs({ text, prefer }: { text: string; prefer?: string }) {
  const hits = findVerbs(text, prefer)
  if (!hits.length) return null
  return (
    <div className="sentence-verbs">
      {hits.map((h) => (
        <details key={h.verb.inf} className="verb-panel">
          <summary>
            <b lang="pt-PT">{h.form}</b> → {h.verb.inf} ({h.verb.fr}) · <span className="muted">{describe(h)}</span>
          </summary>
          <VerbTable hit={h} />
        </details>
      ))}
    </div>
  )
}

/** Verbe principal d'un mot du vocabulaire (« achar que » → achar). */
export function verbOf(item: Item): string | undefined {
  if (item.verb) return item.verb
  if (item.kind === 'verbe') return item.pt.split(/[\s-]/)[0]
  return undefined
}
