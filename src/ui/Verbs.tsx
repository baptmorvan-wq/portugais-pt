import type { Item } from '../core/types'
import { findVerbs, INDICATIVE, isIrregularCell, personMarker, shortTense, verbData, type VerbEntry, type VerbHit } from '../core/verbs'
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
  'Subjonctif présent': 'subjonctif présent',
  'Subjonctif imparfait': 'subjonctif imparfait',
  'Subjonctif futur': 'subjonctif futur',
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

/** Une forme avec sa marque de personne en couleur (la même couleur dans tous les temps). */
export function ConjForm({ form, person }: { form: string; person: number }) {
  const [head, mark] = personMarker(form, person)
  return (
    <b lang="pt-PT">
      {head}
      {mark && <span className={`pm pm-${person}`}>{mark}</span>}
    </b>
  )
}

function TenseBox({ v, t, used }: { v: VerbEntry; t: string; used: (t: string, p: number) => boolean }) {
  const { persons, bridges } = verbData()
  const bridge = bridges?.[t]
  return (
    <div className="tense">
      <div className="tense-name">{t}</div>
      {v.tenses[t]?.map((f, p) =>
        f ? (
          <div key={p} className={`conj-row${used(t, p) ? ' used' : ''}${isIrregularCell(v, t, p) ? ' irr' : ''}`}>
            <span className="pers">{persons[p].split(' / ')[0]}</span> <ConjForm form={f} person={p} />
          </div>
        ) : null,
      )}
      {bridge && <div className="bridge-rule">↪ {bridge.rule}</div>}
      <TenseHint tense={t} />
    </div>
  )
}

export function VerbTable({ hit, compact = false }: { hit: VerbHit; compact?: boolean }) {
  const { tenses } = verbData()
  const v = hit.verb
  const used = (t: string, p: number) => hit.cells.some(([ct, cp]) => ct === t && cp === p)
  const main = tenses.filter((t) => INDICATIVE.includes(t))
  const derived = tenses.filter((t) => !INDICATIVE.includes(t))
  const derivedUsed = hit.cells.some(([t]) => derived.includes(t))
  return (
    <div className="verb-table">
      <div className="verb-meta">
        <span className={`badge ${v.kind === 'irrégulier' ? 'mastery-court' : 'mastery-maitrise'}`}>{v.kind}</span>
        <span className="small muted">groupe {v.group}</span>
        {v.family && <span className="badge soft">famille : {v.family}</span>}
      </div>
      {v.note && <div className="small muted" style={{ marginTop: 4 }}>{v.note}</div>}
      {v.refl && <div className="small muted" style={{ marginTop: 4 }}>Verbe pronominal : levanto-me, levantas-te, levanta-se…</div>}
      {!compact && <PersonLegend />}
      <div className="tense-grid">
        {main.map((t) => (
          <TenseBox key={t} v={v} t={t} used={used} />
        ))}
      </div>
      {derived.some((t) => v.tenses[t]) && (
        <details className="derived" open={derivedUsed}>
          <summary>Subjonctifs et impératif (B1) : ils se déduisent des formes ci-dessus</summary>
          <div className="tense-grid">
            {derived.map((t) => (
              <TenseBox key={t} v={v} t={t} used={used} />
            ))}
          </div>
        </details>
      )}
      <div className="small muted" style={{ marginTop: 6 }}>
        {v.participle && (
          <>
            Participe : <b lang="pt-PT">{v.participle}</b> (tenho {v.participle}). {' '}
          </>
        )}
        À l’oral, le futur se dit surtout avec ir + infinitif : vou {v.inf}, vais {v.inf}…
      </div>
    </div>
  )
}

/** Légende des couleurs : une couleur par personne, identique dans tous les temps. */
export function PersonLegend() {
  return (
    <div className="pm-legend small">
      <span>
        tu <span className="pm pm-1">-s</span>
      </span>
      <span>
        nós <span className="pm pm-3">-mos</span>
      </span>
      <span>
        eles <span className="pm pm-4">-m</span>
      </span>
      <span className="muted">· surligné = irrégulier</span>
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

/** Toute la ligne du temps, la case demandée en évidence : la forme reste reliée aux autres. */
export function MiniRow({ v, tense, person }: { v: VerbEntry; tense: string; person: number }) {
  const pron = verbData().sayPronouns ?? []
  const all = v.tenses[tense] ?? v.phrases?.[tense]?.map((r) => r?.ans ?? '') ?? []
  // Impératif : seule la forme « tu » est travaillée (les autres viennent du subjonctif).
  const forms = tense === 'Impératif' ? all.map((f, p) => (p === person ? f : '')) : all
  return (
    <div className="mini-row" aria-label={`${shortTense(tense)} de ${v.inf}`}>
      {forms.map((f, p) =>
        f ? (
          <span key={p} className={`cell${p === person ? ' target' : ''}`} lang="pt-PT">
            <span className="muted">{pron[p]}</span> <Form form={f} person={p} />
          </span>
        ) : null,
      )}
    </div>
  )
}

/** Forme colorée ; pour « vou fazer », seul l'auxiliaire porte la personne. */
export function Form({ form, person }: { form: string; person: number }) {
  const i = form.indexOf(' ')
  if (i < 0) return <ConjForm form={form} person={person} />
  if (/^(me|te|se|nos) /.test(form))
    return (
      <>
        <b>{form.slice(0, i)}</b> <ConjForm form={form.slice(i + 1)} person={person} />
      </>
    )
  return (
    <>
      <ConjForm form={form.slice(0, i)} person={person} /> <b>{form.slice(i + 1)}</b>
    </>
  )
}

