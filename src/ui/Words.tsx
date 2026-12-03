import { PtText } from './PtText'
import { TutorButton } from './Tutor'
import { isFalseFriend, itemContext } from './Exercises'
import { SentenceVerbs, verbOf } from './Verbs'
import { useEffect, useMemo, useState } from 'react'
import { getCards } from '../data/repo'
import { MASTERY_LABEL, mastery, type CardRecord } from '../core/srs'
import { stripAccents } from '../core/text'
import { useApp } from './context'
import { AudioButton, AudioPair } from './Audio'

type Filter = 'tous' | 'appris' | 'nouveaux'

export function Words({ onLearnTheme }: { onLearnTheme: (theme: string) => void }) {
  const { catalog } = useApp()
  const [cards, setCards] = useState<Map<string, CardRecord>>(new Map())
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState<Filter>('tous')
  const [theme, setTheme] = useState('')
  const [open, setOpen] = useState<string | null>(null)

  useEffect(() => {
    getCards().then(setCards)
  }, [])

  const themes = useMemo(() => {
    const count = new Map<string, number>()
    for (const it of catalog.items) for (const t of it.themes) count.set(t, (count.get(t) ?? 0) + 1)
    return [...count.entries()].sort((a, b) => b[1] - a[1])
  }, [catalog])

  const list = useMemo(() => {
    const needle = stripAccents(q.toLowerCase().trim())
    return catalog.items.filter((it) => {
      const learned = !!cards.get(it.id)?.learnedAt
      if (filter === 'appris' && !learned) return false
      if (filter === 'nouveaux' && learned) return false
      if (theme && !it.themes.includes(theme)) return false
      if (needle && !stripAccents(`${it.pt} ${it.fr} ${(it.alt ?? []).join(' ')}`.toLowerCase()).includes(needle)) return false
      return true
    })
  }, [catalog, cards, q, filter, theme])

  return (
    <div className="page">
      <h1>Vocabulaire</h1>
      <input className="search" type="search" placeholder="Chercher en français ou en portugais" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Chercher un mot" />
      <div className="chips" style={{ marginTop: 10 }}>
        {(['tous', 'appris', 'nouveaux'] as Filter[]).map((f) => (
          <button key={f} className="chip" aria-pressed={filter === f} onClick={() => setFilter(f)}>
            {f === 'tous' ? 'Tous' : f === 'appris' ? 'Appris' : 'À découvrir'}
          </button>
        ))}
      </div>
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
        {list.slice(0, 300).map((it) => {
          const c = cards.get(it.id)
          const m = mastery(c)
          const isOpen = open === it.id
          return (
            <div key={it.id}>
              <button className="word-row" onClick={() => setOpen(isOpen ? null : it.id)} aria-expanded={isOpen}>
                <div style={{ flex: 1 }}>
                  <div className="pt" lang="pt-PT">
                    {it.pt}
                  </div>
                  <div className="fr">{it.fr}</div>
                </div>
                <span className={`badge ${m === 'nouveau' ? 'soft' : 'mastery-' + m}`}>{m === 'nouveau' ? it.level : MASTERY_LABEL[m]}</span>
              </button>
              {isOpen && (
                <div style={{ padding: '4px 4px 14px' }}>
                  <div className="row" style={{ gap: 8 }}>
                    <AudioButton text={it.pt} />
                    <AudioButton text={it.pt} slow />
                  </div>
                  <p style={{ marginBottom: 2, fontWeight: 700 }}>
                    <PtText text={it.ex.pt} />
                  </p>
                  <p className="muted" style={{ marginTop: 0 }}>
                    {it.ex.fr}
                  </p>
                  <div className="row" style={{ gap: 8 }}><AudioPair text={it.ex.pt} /><TutorButton context={itemContext(it, 'Liste de vocabulaire')} label="Une question ?" /></div>
                  <SentenceVerbs text={it.ex.pt} prefer={verbOf(it)} />
                  {it.alt?.length ? <p className="small">Aussi accepté : {it.alt.join(', ')}</p> : null}
                  {it.note && <p className={`small notice ${isFalseFriend(it.note) ? 'faux-ami' : 'info'}`}>{it.note}</p>}
                  <p className="small muted">
                    {it.level} · {it.themes.join(', ')}
                    {c?.learnedAt && (
                      <>
                        <br />
                        {c.correct} réussite(s), {c.wrong} erreur(s) · prochaine révision le {new Date(c.fsrs.due).toLocaleDateString('fr-FR')}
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
