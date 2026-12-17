// Histoire du jour de Sardi : un petit texte fait de mots déjà appris, lu à voix haute,
// chaque mot touchable pour sa traduction, la version française en gardant « FR » appuyé.
import { useEffect, useRef, useState } from 'react'
import { coverage, pickStory, wordState, type Story } from '../core/stories'
import { getCards } from '../data/repo'
import { genStories, knownFn, loadStories, markStoryRead, readStories, todayStory, writeStory } from '../data/stories'
import { getAiKey } from '../platform/ai'
import { glossOf } from '../core/gloss'
import { findVerbs, verbGloss } from '../core/verbs'
import { canSpeak, stop as stopAudio } from '../platform/tts'
import { isPaused } from '../platform/pause'
import { StoryCycle } from './StoryCycle'
import { haptic, sfx } from '../platform/feedback'
import { useApp } from './context'
import { useSpeak } from './Audio'
import { PtText } from './PtText'
import { HoldFrButton, useHold } from './HoldFr'
import { TutorButton } from './Tutor'
import { Sardi } from './Sardi'
import { Drawn } from './Drawn'
import { IconBack, IconSnail } from './icons'

/** Carte de l'accueil : l'histoire du jour, si une histoire est assez facile pour les mots appris. */
/** Mots appris à partir desquels Sardi peut écrire une histoire (autant que pour la 1re histoire du livre). */
const GEN_MIN_KNOWN = 150

/** Les histoires écrites par Sardi ont un id « g… » (data/stories.ts). */
export const isGenerated = (s: Story) => s.id.startsWith('g')

/** Carte de l'accueil : l'histoire du jour, si une histoire est assez facile pour les mots appris. */
export function StoryCard({ onOpen, onOutside }: { onOpen: (s: Story) => void; onOutside?: () => void }) {
  const { catalog } = useApp()
  const [state, setState] = useState<{ story: Story; pct: number; read: boolean } | null>(null)
  // Toutes les histoires faciles sont lues : Sardi peut en écrire une nouvelle (avec une clé IA).
  const [canWrite, setCanWrite] = useState(false)
  const [writing, setWriting] = useState<'idle' | 'busy' | string>('idle')
  useEffect(() => {
    let alive = true
    void (async () => {
      try {
        const [stories, cards, read] = await Promise.all([loadStories(), getCards(), readStories()])
        const known = knownFn(cards, catalog)
        const story = await todayStory(stories, known)
        if (!alive) return
        if (story) setState({ story, pct: Math.round(coverage(story, known).ratio * 100), read: read.has(story.id) })
        const nKnown = [...cards.keys()].filter(known).length
        const left = pickStory([...stories, ...(await genStories())], known, read)
        if (alive) setCanWrite(!!getAiKey() && nKnown >= GEN_MIN_KNOWN && (!story || read.has(story.id)) && !left)
      } catch {
        /* pas d'histoire (fichier absent hors ligne) : la carte ne s'affiche pas */
      }
    })()
    return () => {
      alive = false
    }
  }, [catalog])
  const write = async () => {
    setWriting('busy')
    try {
      const s = await writeStory(catalog)
      setWriting('idle')
      onOpen(s)
    } catch (e) {
      setWriting(e instanceof Error && e.message.startsWith('Sardi') ? e.message : 'Sardi n’arrive pas à écrire pour l’instant. Vérifie ta connexion et réessaie.')
    }
  }
  if (!state && !canWrite) return null
  return (
    <>
      <h2>Histoire du jour</h2>
      {state && (
        <button className={`story-card${state.read ? ' read' : ''}`} onClick={() => onOpen(state.story)}>
          <span className="story-card-sardi" aria-hidden>
            <Sardi size={52} bubbles={false} />
          </span>
          <span style={{ flex: 1 }}>
            <b lang="pt-PT">{state.story.title}</b>
            <span className="small">
              {state.read ? 'Lue · à relire quand tu veux' : `${state.pct} % de mots que tu connais`}
              {isGenerated(state.story) && ' · écrite par Sardi'}
            </span>
          </span>
          {state.read ? <Drawn name="ok" size={28} /> : <Drawn name="book" size={30} />}
        </button>
      )}
      {canWrite && (
        <div className="story-write">
          <button className="btn small" onClick={() => void write()} disabled={writing === 'busy'}>
            {writing === 'busy' ? 'Sardi écrit ton histoire…' : 'Une nouvelle histoire de Sardi'}
          </button>
          {writing !== 'idle' && writing !== 'busy' && <p className="small story-write-err">{writing}</p>}
        </div>
      )}
      {onOutside && (
        <button className="btn ghost small outside-link" onClick={onOutside}>
          Écouter des podcasts
        </button>
      )}
    </>
  )
}

/** Stabilité FSRS (jours) sous laquelle un mot appris est encore « en cours d'apprentissage ». */
const LEARNING_STABILITY = 10

/** Traduction d'un mot de l'histoire (glossaire, sinon verbe conjugué). */
function tr(w: string): string {
  const g = glossOf(w)
  if (g) return g
  const v = findVerbs(w)[0]
  return (v && verbGloss(v)) || '—'
}

export function StoryReader({ story, onBack, onOpen }: { story: Story; onBack: () => void; onOpen: (s: Story) => void }) {
  const { catalog } = useApp()
  const say = useSpeak()
  const [known, setKnown] = useState<((id: string) => boolean) | null>(null)
  // Mots en cours d'apprentissage (appris, mémoire encore fragile) : soulignés discrètement.
  const [learning, setLearning] = useState<((id: string) => boolean) | null>(null)
  // Histoire pas encore lue : on l'écoute d'abord (core/storyCycle.ts), puis le texte se révèle.
  const [cycle, setCycle] = useState<Story[] | null>(null)
  const [cur, setCur] = useState<number | null>(null)
  const [playing, setPlaying] = useState(false)
  const [slow, setSlow] = useState(false)
  const [done, setDone] = useState(false)
  const [others, setOthers] = useState<Story[]>([])
  const [held, holdProps] = useHold()
  const run = useRef(0)

  useEffect(() => {
    getCards().then((c) => {
      setKnown(() => knownFn(c, catalog))
      setLearning(() => (id: string) => {
        const r = c.get(id)
        return !!r?.learnedAt && !r.easy && (r.fsrs.stability ?? 0) < LEARNING_STABILITY
      })
    })
  }, [catalog])
  useEffect(() => {
    if (isPaused('audio') || !canSpeak()) return
    let alive = true
    void Promise.all([loadStories(), readStories()])
      .then(([all, read]) => {
        if (alive && !read.has(story.id)) setCycle(all)
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [story.id])
  useEffect(() => {
    window.scrollTo(0, 0)
    const r = run
    return () => {
      r.current++
      stopAudio()
    }
  }, [story.id])

  const stopReading = () => {
    run.current++
    stopAudio()
    setPlaying(false)
    setCur(null)
  }
  const playFrom = async (from: number) => {
    const id = ++run.current
    stopAudio()
    setPlaying(true)
    for (let i = from; i < story.sentences.length; i++) {
      setCur(i)
      try {
        await say(story.sentences[i].pt, slow)
      } catch {
        /* phrase sans voix : on passe à la suivante */
      }
      if (run.current !== id) return
      await new Promise((r) => setTimeout(r, slow ? 450 : 250))
      if (run.current !== id) return
    }
    setPlaying(false)
    setCur(null)
  }

  const finish = async () => {
    stopReading()
    await markStoryRead(story.id)
    sfx.goal()
    haptic('correct')
    setDone(true)
    const [all, read] = await Promise.all([loadStories(), readStories()])
    setOthers(all.filter((s) => read.has(s.id) && s.id !== story.id).sort((a, b) => (read.get(b.id)!.getTime() - read.get(a.id)!.getTime())))
    window.scrollTo(0, 0)
  }

  const cov = known ? coverage(story, known) : null
  const fullText = story.sentences.map((s) => s.pt).join(' ')

  return (
    <div className="session story">
      <div className="session-top">
        <button className="icon-btn" onClick={() => (stopReading(), onBack())} aria-label="Retour">
          <IconBack />
        </button>
        <div style={{ flex: 1 }}>
          <b>Histoire du jour</b>
        </div>
        <TutorButton
          context={`L’élève lit l’histoire du jour « ${story.title} » (lecture facile en portugais du Portugal, écrite avec ses mots).\nTexte :\n${story.sentences.map((s) => `${s.pt} (${s.fr})`).join('\n')}`}
        />
      </div>
      <div className="stage" style={{ paddingBottom: 24 }}>
        {cycle && !done ? (
          <StoryCycle story={story} all={cycle} onDone={() => (setCycle(null), window.scrollTo(0, 0))} />
        ) : done ? (
          <StoryDone story={story} unknown={cov?.unknown ?? []} others={others} onOpen={onOpen} onBack={onBack} />
        ) : (
          <>
            <div className="story-head">
              <Sardi size={64} talk={playing} />
              <div>
                <h1 lang={held ? 'fr' : 'pt-PT'}>{held ? story.titleFr : story.title}</h1>
                {cov && <div className="small muted">{Math.round(cov.ratio * 100)} % de mots connus</div>}
              </div>
            </div>
            <div className="story-controls">
              <button className={`btn${playing ? ' ghost' : ''}`} onClick={() => (playing ? stopReading() : void playFrom(0))}>
                <Drawn name={playing ? 'close' : 'play'} size={22} className="ic" />
                {playing ? 'Arrêter' : 'Écouter l’histoire'}
              </button>
              <button
                type="button"
                className={`chip story-slow${slow ? ' on' : ''}`}
                aria-pressed={slow}
                aria-label="Lecture lente"
                onClick={() => {
                  setSlow((v) => !v)
                  if (playing) stopReading()
                }}
              >
                <IconSnail />
              </button>
              <HoldFrButton held={held} props={holdProps} />
            </div>
            <article className="card story-text" aria-label={held ? 'Histoire en français' : 'Histoire en portugais'}>
              {story.sentences.map((s, i) =>
                held ? (
                  <span key={i} className="story-s" lang="fr">
                    {s.fr}{' '}
                  </span>
                ) : (
                  <span key={i} className={`story-s${cur === i ? ' on' : ''}`}>
                    <PtText
                      text={s.pt}
                      wordClass={(n) => {
                        const ref = s.w[n]?.[1]
                        if (ref === undefined || !known) return undefined
                        if (wordState(ref, known) === 'unknown') return 'new-word'
                        return Array.isArray(ref) && learning && ref.some(learning) ? 'learning-word' : undefined
                      }}
                    />{' '}
                  </span>
                ),
              )}
            </article>
            {cov && cov.unknown.length > 0 && !held && <p className="small muted story-legend">Touche un mot pour le traduire.</p>}
            <button className="btn block cta" style={{ marginTop: 16 }} onClick={() => void finish()} aria-label={`J’ai lu l’histoire : ${fullText.slice(0, 40)}…`}>
              J’ai lu l’histoire
            </button>
          </>
        )}
      </div>
    </div>
  )
}

function StoryDone({ story, unknown, others, onOpen, onBack }: { story: Story; unknown: string[]; others: Story[]; onOpen: (s: Story) => void; onBack: () => void }) {
  return (
    <div className="story-done">
      <div className="story-head">
        <Sardi size={72} says="Muito bem!" />
        <div>
          <h1 lang="pt-PT">Muito bem!</h1>
          <div className="small muted">
            « <span lang="pt-PT">{story.title}</span> » lue. Demain, une nouvelle histoire.
          </div>
        </div>
      </div>
      {unknown.length > 0 && (
        <>
          <h2>Mots nouveaux de l’histoire</h2>
          <div className="card story-words">
            {unknown.map((w) => (
              <div key={w} className="row spread">
                <b lang="pt-PT">{w}</b>
                <span className="muted">{tr(w)}</span>
              </div>
            ))}
          </div>
        </>
      )}
      <button className="btn block cta" style={{ marginTop: 16 }} onClick={onBack}>
        Continuer
      </button>
      {others.length > 0 && (
        <>
          <h2>Relire une histoire</h2>
          <div className="stack">
            {others.map((s) => (
              <button key={s.id} className="card story-old" onClick={() => onOpen(s)}>
                <b lang="pt-PT">{s.title}</b>
                <span className="small muted">{s.titleFr}</span>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  )
}
