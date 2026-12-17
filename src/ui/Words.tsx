import { PtText } from './PtText'
import { TutorButton } from './Tutor'
import { isFalseFriend, itemContext, OtherSense } from './Exercises'
import { SentenceVerbs, verbOf } from './Verbs'
import { useEffect, useMemo, useState } from 'react'
import { getCards, getProgress, setEasy } from '../data/repo'
import { ENTRY_RULE, EXIT_RULE, exitHint, exitProgress, type Difficulty } from '../core/difficult'
import { MASTERY_LABEL, type CardRecord } from '../core/srs'
import { effectiveDue, LONG_RULE, MASTER_RULE, nextStepHint, type MemoryState } from '../core/memory'
import { stripAccents } from '../core/text'
import { useApp } from './context'
import { AudioButton, AudioPair } from './Audio'
import { MnemoTip } from './Mnemo'
import { prefetchMnemos } from '../platform/mnemo'

export type Filter = 'tous' | 'appris' | 'nouveaux' | 'difficiles'

interface Props {
  onLearnTheme: (theme: string) => void
  onPracticeHard: () => void
  initialFilter?: Filter
}

export function Words({ onLearnTheme, onPracticeHard, initialFilter = 'tous' }: Props) {
  const { catalog } = useApp()
  const [cards, setCards] = useState<Map<string, CardRecord>>(new Map())
  const [diff, setDiff] = useState<Map<string, Difficulty>>(new Map())
  const [memory, setMemory] = useState<Map<string, MemoryState>>(new Map())
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState<Filter>(initialFilter)
  const [theme, setTheme] = useState('')
  const [open, setOpen] = useState<string | null>(null)

  useEffect(() => {
    getProgress().then((p) => {
      setCards(p.cards)
      setDiff(p.diff)
      setMemory(p.memory)
    })
  }, [])

  const isHard = (id: string) => !!diff.get(id)?.hard && !!cards.get(id)?.learnedAt
  const hardCount = useMemo(() => catalog.items.filter((it) => isHard(it.id)).length, [catalog, diff, cards]) // eslint-disable-line react-hooks/exhaustive-deps

  const themes = useMemo(() => {
    const count = new Map<string, number>()
    for (const it of catalog.items) for (const t of it.themes) count.set(t, (count.get(t) ?? 0) + 1)
    return [...count.entries()].sort((a, b) => b[1] - a[1])
  }, [catalog])

  const list = useMemo(() => {
    const needle = stripAccents(q.toLowerCase().trim())
    const out = catalog.items.filter((it) => {
      const learned = !!cards.get(it.id)?.learnedAt
      if (filter === 'appris' && !learned) return false
      if (filter === 'nouveaux' && learned) return false
      if (filter === 'difficiles' && !isHard(it.id)) return false
      if (theme && !it.themes.includes(theme)) return false
      if (needle && !stripAccents(`${it.pt} ${it.fr} ${(it.alt ?? []).join(' ')}`.toLowerCase()).includes(needle)) return false
      return true
    })
    // Les moins bien réussis en premier.
    if (filter === 'difficiles') out.sort((a, b) => (diff.get(a.id)?.rate ?? 0) - (diff.get(b.id)?.rate ?? 0))
    return out
  }, [catalog, cards, diff, q, filter, theme]) // eslint-disable-line react-hooks/exhaustive-deps

  // Astuces de Sardi préparées d'avance pour les mots difficiles (lisibles ensuite hors ligne).
  useEffect(() => {
    if (filter !== 'difficiles' || !hardCount) return
    void prefetchMnemos(list)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter, hardCount])

  return (
    <div className="page" data-tuto="mots">
      <h1>Vocabulaire</h1>
      <input className="search" type="search" placeholder="Chercher en français ou en portugais" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Chercher un mot" />
      <div className="chips" style={{ marginTop: 10 }}>
        {(['tous', 'appris', 'nouveaux', 'difficiles'] as Filter[]).map((f) => (
          <button key={f} className="chip" aria-pressed={filter === f} onClick={() => setFilter(f)}>
            {f === 'tous' ? 'Tous' : f === 'appris' ? 'Appris' : f === 'nouveaux' ? 'À découvrir' : `Difficiles (${hardCount})`}
          </button>
        ))}
      </div>
      {filter === 'difficiles' && (
        <div className="card hard-card" style={{ marginTop: 10 }}>
          <p className="small" style={{ marginTop: 0 }}>
            {ENTRY_RULE} Il revient alors chaque jour dans tes révisions, surtout en exercices où tu dois le retrouver toi-même, et tu dois le réussir 2 fois par séance.
          </p>
          <p className="small" style={{ fontWeight: 700 }}>{EXIT_RULE}</p>
          {hardCount > 0 ? (
            <button className="btn coral block" onClick={onPracticeHard}>
              Les retravailler maintenant
            </button>
          ) : (
            <p className="small muted" style={{ marginBottom: 0 }}>
              Aucun mot difficile pour l’instant. Bravo !
            </p>
          )}
        </div>
      )}
      {filter === 'appris' && (
        <div className="card" style={{ marginTop: 10 }}>
          <p className="small" style={{ margin: 0 }}>
            {LONG_RULE} {MASTER_RULE} Avant ça, le mot revient au plus tard 1, 3 puis 7 jours après chaque réussite.
          </p>
        </div>
      )}
      <select className="search" style={{ marginTop: 10 }} value={theme} onChange={(e) => setTheme(e.target.value)} aria-label="Thème">
        <option value="">Tous les thèmes</option>
        {themes.map(([t, n]) => (
          <option key={t} value={t}>
            {t} ({n})
          </option>
        ))}
      </select>
      {theme && (
        <button className="btn block" style={{ marginTop: 10 }} onClick={() => onLearnTheme(theme)}>
          Apprendre des mots de « {theme} »
        </button>
      )}
      <p className="small muted">{list.length} entrée(s)</p>
      <div className="list-card">
        {list.map((it) => {
          const c = cards.get(it.id)
          const mem = memory.get(it.id)
          const m = c?.learnedAt ? (mem?.level ?? 'court') : 'nouveau'
          const d = diff.get(it.id)
          const hard = isHard(it.id)
          const isOpen = open === it.id
          return (
            <div key={it.id}>
              <button className="word-row" onClick={() => setOpen(isOpen ? null : it.id)} aria-expanded={isOpen}>
                <div style={{ flex: 1 }}>
                  <div className="pt" lang="pt-PT">
                    {it.pt}
                  </div>
                  <div className="fr">{it.fr}</div>
                  {hard && d && (
                    <div className="hard-progress" role="progressbar" aria-label="Avancement pour sortir des mots difficiles" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(exitProgress(d) * 100)}>
                      <div style={{ width: `${Math.round(exitProgress(d) * 100)}%` }} />
                    </div>
                  )}
                </div>
                {c?.easy && <span className="badge soft">Écarté</span>}
                {hard && !c?.easy && <span className="badge hard">Difficile</span>}
                <span className={`badge ${m === 'nouveau' ? 'soft' : 'mastery-' + m}`}>{m === 'nouveau' ? it.level : MASTERY_LABEL[m]}</span>
              </button>
              {isOpen && (
                <div style={{ padding: '4px 4px 14px' }} data-tuto="mot-ouvert">
                  <div className="row" style={{ gap: 8 }}>
                    <AudioButton text={it.pt} />
                    <AudioButton text={it.pt} slow />
                  </div>
                  {hard && <MnemoTip key={it.id} item={it} />}
                  <p style={{ marginBottom: 2, fontWeight: 700 }}>
                    <PtText text={it.ex.pt} />
                  </p>
                  <p className="muted" style={{ marginTop: 0 }}>
                    {it.ex.fr}
                  </p>
                  <div className="row" style={{ gap: 8 }}><AudioPair text={it.ex.pt} /><TutorButton context={itemContext(it, 'Liste de vocabulaire')} label="Demander à Sardi (IA)" /></div>
                  <SentenceVerbs text={it.ex.pt} prefer={verbOf(it)} />
                  {it.alt?.length ? <p className="small">Aussi accepté : {it.alt.join(', ')}</p> : null}
                  <OtherSense item={it} />
                  {it.note && <p className={`small notice ${isFalseFriend(it.note) ? 'faux-ami' : 'info'}`}>{it.note}</p>}
                  <button
                    className="btn ghost small"
                    onClick={async () => {
                      await setEasy(it.id, !c?.easy)
                      setCards(await getCards())
                    }}
                  >
                    {c?.easy ? 'Remettre ce mot dans mes séances' : 'Trop facile : ne plus me le proposer'}
                  </button>
                  <p className="small muted">
                    {it.level} · {it.themes.join(', ')}
                    {c?.learnedAt && (
                      <>
                        <br />
                        {c.correct} réussite(s), {c.wrong} erreur(s) · prochaine révision le {effectiveDue(c.fsrs.due, mem).toLocaleDateString('fr-FR')}
                      </>
                    )}
                    {c?.learnedAt && mem && !hard && (
                      <>
                        <br />
                        {nextStepHint(mem)}
                      </>
                    )}
                    {hard && d && (
                      <>
                        <br />
                        <b>Mot difficile</b> : {exitHint(d)}
                      </>
                    )}
                  </p>
                </div>
              )}
            </div>
          )
        })}
      </div>
      {list.length > 300 && <p className="small muted">Affine ta recherche pour voir les autres mots.</p>}
    </div>
  )
}
