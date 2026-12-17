// Écoute dehors (étape 2 du plan « Élargir Fala à toute la langue ») : des podcasts gratuits en
// portugais du Portugal, classés par niveau (liens seulement, rien n'est hébergé), et un champ pour
// coller la transcription d'un épisode : Fala mesure la part de mots connus (en lemmes, mêmes
// règles que les histoires) et propose d'apprendre les mots du catalogue qui manquent.
import { useState } from 'react'
import { loadLemmas, makeAnnotator, splitSentences } from '../core/lemmas'
import { glossOf } from '../core/gloss'
import { getCards, recordIntro } from '../data/repo'
import { knownFn } from '../data/stories'
import { useApp } from './context'
import { IconBack } from './icons'

interface Podcast {
  name: string
  url: string
  level: string
  note: string
}

/** Vérifiés le 17/12/2026 (page Portugalist des podcasts pt-PT et sites des auteurs). */
export const PODCASTS: Podcast[] = [
  { name: 'Portuguese Lab', url: 'https://www.portugueselab.com/podcast', level: 'A1–B1', note: 'transcriptions gratuites' },
  { name: 'Storyglot', url: 'https://storyglot.com/podcast/', level: 'A1–B2', note: 'niveau indiqué par épisode, transcriptions gratuites' },
  { name: 'Portuguese with Leo (débutant)', url: 'https://portuguesewithleo.teachable.com/p/beginner-portuguese-podcast', level: 'A2', note: 'textes bilingues gratuits (inscription gratuite)' },
  { name: 'Portuguese From Portugal', url: 'https://www.portuguesefromportugal.com/articles', level: 'A2–B1', note: 'gratuit' },
  { name: 'Portuguesepedia', url: 'https://portuguesepedia.com/', level: 'A2–B1', note: 'quelques épisodes gratuits par semaine' },
  { name: 'Practice Portuguese', url: 'https://www.practiceportuguese.com/', level: 'A1–C1', note: 'audio gratuit, transcriptions payantes' },
  { name: 'Portuguese with Leo (intermédiaire)', url: 'https://portuguesewithleo.teachable.com/p/intermediate-portuguese-podcast', level: 'B1–B2', note: 'transcriptions gratuites' },
  { name: 'Say It in Portuguese', url: 'https://sayitinportuguese.pt/podcast/', level: 'B1–B2', note: 'transcriptions gratuites' },
]

/** Mots du catalogue proposés à l'apprentissage après un extrait. */
export const OUTSIDE_ADD = 5

export interface OutsideResult {
  ratio: number
  total: number
  /** Mots du catalogue pas encore appris, par ordre d'apparition : [mot du texte, id]. */
  learnable: [string, string][]
  /** Mots hors du catalogue (traduits si le glossaire les connaît). */
  outside: string[]
}

/** Verdict d'un extrait selon la part de mots connus (Hu & Nation, van Zeeland & Schmitt). */
export function verdict(ratio: number): string {
  if (ratio >= 0.98) return 'Facile : à écouter sans aide.'
  if (ratio >= 0.95) return 'Bon niveau : écoute-le, puis relis la transcription.'
  if (ratio >= 0.9) return 'Possible avec la transcription sous les yeux.'
  return 'Difficile pour l’instant : garde-le pour plus tard.'
}

export function Outside({ onBack }: { onBack: () => void }) {
  const { catalog } = useApp()
  const [text, setText] = useState('')
  const [res, setRes] = useState<OutsideResult | null>(null)
  const [added, setAdded] = useState<string[] | null>(null)
  const [err, setErr] = useState(false)

  const measure = async () => {
    setErr(false)
    setAdded(null)
    try {
      const [ix, cards] = await Promise.all([loadLemmas(import.meta.env.BASE_URL), getCards()])
      const an = makeAnnotator(ix, catalog.byId)
      const known = knownFn(cards, catalog)
      let total = 0
      let ok = 0
      const learnable: [string, string][] = []
      const outside: string[] = []
      for (const s of splitSentences(text))
        for (const [t, ref] of an.annotate(s)) {
          total++
          if (ref === 0) ok++
          else if (ref === 1) {
            if (!outside.includes(t.toLowerCase())) outside.push(t.toLowerCase())
          } else if (ref.some(known)) ok++
          else {
            const id = ref.find((x) => catalog.byId.has(x) && !cards.has(x))
            if (id && !learnable.some(([, i]) => i === id)) learnable.push([t.toLowerCase(), id])
          }
        }
      setRes({ ratio: total ? ok / total : 0, total, learnable, outside })
    } catch {
      setErr(true)
    }
  }

  const learn = async () => {
    if (!res) return
    const ids = res.learnable.slice(0, OUTSIDE_ADD).map(([, id]) => id)
    for (const id of ids) await recordIntro(id)
    setAdded(ids)
  }

  return (
    <div className="session outside">
      <div className="session-top">
        <button className="icon-btn" onClick={onBack} aria-label="Retour">
          <IconBack />
        </button>
        <div style={{ flex: 1 }}>
          <b>Écoute dehors</b>
        </div>
      </div>
      <div className="stage" style={{ paddingBottom: 24 }}>
        <h1>Podcasts en portugais du Portugal</h1>
        <div className="stack">
          {PODCASTS.map((p) => (
            <a key={p.url} className="card outside-pod" href={p.url} target="_blank" rel="noopener noreferrer">
              <span className="outside-level">{p.level}</span>
              <span style={{ flex: 1 }}>
                <b>{p.name}</b>
                <span className="small muted">{p.note}</span>
              </span>
            </a>
          ))}
        </div>

        <h2>Colle la transcription d’un épisode</h2>
        <textarea
          className="text-input outside-text"
          value={text}
          onChange={(e) => {
            setText(e.target.value)
            setRes(null)
          }}
          placeholder="Le texte en portugais"
          lang="pt-PT"
          rows={6}
          aria-label="Transcription en portugais"
        />
        <button className="btn block" style={{ marginTop: 10 }} disabled={!text.trim()} onClick={() => void measure()}>
          Mesurer
        </button>
        {err && <div className="notice err">Hors ligne : la mesure a besoin d’une connexion la première fois.</div>}
        {res && (
          <div className="card outside-res" role="status">
            <div className="outside-pct">{Math.round(res.ratio * 100)} %</div>
            <div className="muted">de mots que tu connais · {verdict(res.ratio)}</div>
            {res.learnable.length > 0 && (
              <>
                <h3>Mots de Fala à apprendre</h3>
                <div className="story-words">
                  {res.learnable.slice(0, OUTSIDE_ADD).map(([t, id]) => (
                    <div key={id} className="row spread">
                      <b lang="pt-PT">{catalog.byId.get(id)?.pt ?? t}</b>
                      <span className="muted">{catalog.byId.get(id)?.fr}</span>
                    </div>
                  ))}
                </div>
                {added ? (
                  <p className="small muted">Ajoutés : ils arrivent dans ta prochaine leçon.</p>
                ) : (
                  <button className="btn block" style={{ marginTop: 10 }} onClick={() => void learn()}>
                    Les apprendre
                  </button>
                )}
              </>
            )}
            {res.outside.length > 0 && (
              <>
                <h3>Autres mots</h3>
                <div className="story-words">
                  {res.outside.slice(0, 12).map((w) => (
                    <div key={w} className="row spread">
                      <b lang="pt-PT">{w}</b>
                      <span className="muted">{glossOf(w) ?? ''}</span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
