import type { Item } from '../core/types'
import { findVerbs, verbData, type VerbHit } from '../core/verbs'
import { tenseInfo } from '../core/tenses'

/** Quand utiliser ce temps, avec un exemple pt-PT et sa traduction. */
export function TenseHint({ tense }: { tense?: string }) {
  const info = tenseInfo(tense)
  if (!info) return null
  return (
    <div className="tense-hint">
      <div className="tense-when">{info.when}</div>
      <div className="tense-ex" lang="pt-PT">{info.pt}</div>
      <div className="tense-ex-fr">{info.fr}</div>
    </div>
  )
}

const SHORT: Record<string, string> = {
  'Présent': 'présent',
  'Passé (pretérito perfeito)': 'passé',
  'Imparfait': 'imparfait',
  'Futur': 'futur',
  'Conditionnel': 'conditionnel',
}

// Verbes souvent employés sans sujet à la 3e personne (« Está calor », « Fica perto »).
const NO_IMP = new Set(['ser', 'estar', 'ter', 'ir', 'ficar', 'fazer', 'parecer', 'dar', 'poder', 'saber', 'vir', 'acabar', 'começar', 'chegar', 'custar'])

function describe(h: VerbHit, text: string): string {
  const { persons } = verbData()
  if (!h.cells.length) return 'infinitif'
  // « Põe o casaco… » : verbe en tête de phrase, sans sujet = impératif (tu).
  if (!NO_IMP.has(h.verb.inf) && h.cells.some(([t, p]) => t === 'Présent' && p === 2) && text.trim().startsWith(h.form) && /^[A-ZÀ-Ý]/.test(h.form) && !/\?\s*$/.test(text))
    return 'impératif (tu), même forme que le présent « ele »'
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
            <TenseHint tense={t} />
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
      {hits.map((h) => {
        const d = describe(h, text)
        return (
          <details key={h.verb.inf} className="verb-panel">
            <summary>
              <b lang="pt-PT">{h.form}</b> → {h.verb.inf} ({h.verb.fr}) · <span className="muted">{d}</span>
            </summary>
            {d.startsWith('impératif') && <TenseHint tense="impératif" />}
            <VerbTable hit={h} />
          </details>
        )
      })}
    </div>
  )
}

/** Verbe principal d'un mot du vocabulaire (« achar que » → achar). */
export function verbOf(item: Item): string | undefined {
  if (item.verb) return item.verb
  if (item.kind === 'verbe') return item.pt.split(/[\s-]/)[0]
  return undefined
}
