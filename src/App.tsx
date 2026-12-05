import { useCallback, useEffect, useMemo, useState } from 'react'
import { loadCatalog, type Catalog } from './data/catalog'
import { getCards, getDifficulties, getProgress, hardIds, getCustomItems, getSettings, saveSettings, nextNewIds, dueIds, unfinishedIds, practiceIds, saveSession, DEFAULT_SETTINGS, type Settings } from './data/repo'
import { requestPersistence } from './data/db'
import { createLearnSession, createPracticeSession, createReviewSession, type SessionState } from './core/session'
import type { Dialogue } from './core/types'
import { buildUnits, nextPathWords } from './core/units'
import { setAudioFiles } from './platform/tts'
import { startOfflineKeeper } from './platform/offline'
import { setSoundChoices, sfx } from './platform/feedback'
import { AppContext } from './ui/context'
import { Home } from './ui/Home'
import { SessionScreen } from './ui/Session'
import { TutorSheet } from './ui/Tutor'
import { QueuePanel } from './ui/TutorQueue'
import { Words } from './ui/Words'
import { DialoguePlayer, TalkList } from './ui/Talk'
import { SettingsScreen } from './ui/Settings'
import { IconBook, IconChat, IconGear, IconHome, IconLink } from './ui/icons'
import { VerbsScreen } from './ui/VerbsScreen'
import { ProgressScreen } from './ui/Progress'

type Tab = 'home' | 'words' | 'verbs' | 'talk' | 'settings'

export default function App() {
  const [catalog, setCatalog] = useState<Catalog | null>(null)
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS)
  const [error, setError] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>('home')
  const [session, setSessionRaw] = useState<SessionState | null>(null)
  const [sessionKey, setSessionKey] = useState(0)
  const setSession = (s: SessionState | null) => {
    setSessionKey((k) => k + 1)
    setSessionRaw(s)
  }
  const [dialogue, setDialogue] = useState<Dialogue | null>(null)
  const [homeKey, setHomeKey] = useState(0)
  const [wordsHard, setWordsHard] = useState(false)
  const [showProgress, setShowProgress] = useState(false)

  const reloadCatalog = useCallback(async () => {
    const c = await loadCatalog(await getCustomItems())
    setAudioFiles(c.audio)
    setCatalog(c)
  }, [])

  useEffect(() => {
    Promise.all([reloadCatalog(), getSettings().then(setSettings)]).catch((e) => setError(String(e?.message ?? e)))
    void requestPersistence()
    // Hors ligne déjà téléchargé : on le garde complet tout seul (nouveaux mots, nouvelle version).
    startOfflineKeeper()
    // iOS n'autorise l'audio qu'à la fin d'un toucher (touchend / click), pas au pointerdown :
    // on relance à chaque toucher tant que le son n'est pas actif (il peut être interrompu plus tard).
    const unlock = () => sfx.unlock()
    const evts = ['pointerdown', 'touchend', 'click'] as const
    evts.forEach((e) => window.addEventListener(e, unlock, { passive: true }))
    return () => evts.forEach((e) => window.removeEventListener(e, unlock))
  }, [reloadCatalog])

  useEffect(() => {
    setSoundChoices({ success: settings.successSound, pair: settings.pairSound })
  }, [settings.successSound, settings.pairSound])

  const units = useMemo(() => (catalog ? buildUnits(catalog.items) : []), [catalog])

  const updateSettings = useCallback((patch: Partial<Settings>) => {
    setSettings((s) => {
      const next = { ...s, ...patch }
      void saveSettings(next)
      return next
    })
  }, [])

  if (error)
    return (
      <div className="app">
        <div className="page">
          <h1>Oups</h1>
          <div className="notice err">Impossible de charger l’app : {error}</div>
          <button className="btn" style={{ marginTop: 16 }} onClick={() => location.reload()}>
            Réessayer
          </button>
        </div>
      </div>
    )
  if (!catalog) return <div className="app" aria-busy="true" />

  const startReview = async () => {
    const { cards, diff, memory } = await getProgress()
    const hard = new Set(hardIds(diff, cards, catalog))
    setSession(createReviewSession(dueIds(cards, catalog, new Date(), hard, memory), unfinishedIds(cards, catalog), Date.now(), hard))
  }
  /** Séance dédiée aux mots difficiles, même s'ils ne sont pas encore à réviser. */
  const startHard = async () => {
    const cards = await getCards()
    const ids = hardIds(await getDifficulties(), cards, catalog)
    if (ids.length) setSession(createReviewSession(ids, [], Date.now(), new Set(ids)))
  }
  /** Leçon d'entraînement libre : autant qu'on veut, sur des mots déjà appris. */
  const startPractice = async () => {
    const p = await getProgress()
    const ids = practiceIds(p, catalog)
    if (!ids.length) return
    const s = createPracticeSession(ids, Date.now(), new Set(hardIds(p.diff, p.cards, catalog)))
    await saveSession(s)
    setSession(s)
  }
  /** Rejouer un arrêt déjà fait du parcours : entraînement libre sur ses mots. */
  const startPracticeIds = async (wanted: string[]) => {
    const p = await getProgress()
    const ids = wanted.filter((id) => !p.cards.get(id)?.easy)
    if (!ids.length) return
    const s = createPracticeSession(ids, Date.now(), new Set(hardIds(p.diff, p.cards, catalog)))
    await saveSession(s)
    setSession(s)
  }
  /** Leçon du parcours : ces mots-là (plus les mots qu'ils supposent connus, s'il en manque). */
  const startLearnIds = async (wanted: string[]) => {
    const cards = await getCards()
    const isKnown = (id: string) => !!cards.get(id)?.learnedAt || !!cards.get(id)?.easy
    const ids: string[] = []
    for (const id of wanted) {
      if (isKnown(id)) continue
      for (const r of catalog.byId.get(id)?.requires ?? []) if (catalog.byId.has(r) && !isKnown(r) && !ids.includes(r)) ids.push(r)
      if (!ids.includes(id)) ids.push(id)
    }
    if (!ids.length) return
    const s = createLearnSession(ids, ids.length)
    await saveSession(s)
    setSession(s)
  }
  const startLearn = async (target: number, theme?: string) => {
    const cards = await getCards()
    const isKnown = (id: string) => !!cards.get(id)?.learnedAt || !!cards.get(id)?.easy
    // Sans thème choisi, les nouveaux mots suivent le parcours de l'accueil.
    const ids = theme
      ? nextNewIds(cards, catalog, Number.isFinite(target) ? target : 10, { theme })
      : nextPathWords(units, isKnown, Number.isFinite(target) ? target : 10)
    // Les mots commencés mais pas validés passent en premier.
    const resume = unfinishedIds(cards, catalog)
    const s = createLearnSession([...resume, ...ids.filter((i) => !resume.includes(i))], target)
    await saveSession(s)
    setSession(s)
  }

  const ctx = { catalog, settings, updateSettings, reloadCatalog }

  return (
    <AppContext.Provider value={ctx}>
      <div className={settings.animations ? '' : 'no-anim'}>
        {session ? (
          <SessionScreen
            key={sessionKey}
            initial={session}
            onExit={() => {
              setSession(null)
              setHomeKey((k) => k + 1)
            }}
            onStartLearn={(n) => void startLearn(n)}
            onStartPractice={() => void startPractice()}
          />
        ) : dialogue ? (
          <DialoguePlayer dialogue={dialogue} onBack={() => setDialogue(null)} />
        ) : (
          <div className="app">
            <main>
              {tab === 'home' && showProgress && <ProgressScreen onBack={() => setShowProgress(false)} onHard={() => void startHard()} />}
              {tab === 'home' && !showProgress && (
                <Home
                  key={homeKey}
                  onReview={startReview}
                  onLearnIds={(ids) => void startLearnIds(ids)}
                  onPractice={() => void startPractice()}
                  onPracticeIds={(ids) => void startPracticeIds(ids)}
                  onResume={(s) => setSession(s)}
                  onTalk={() => setTab('talk')}
                  onHard={() => void startHard()}
                  onShowHard={() => {
                    setWordsHard(true)
                    setTab('words')
                  }}
                  onProgress={() => {
                    setShowProgress(true)
                    window.scrollTo(0, 0)
                  }}
                />
              )}
              {tab === 'words' && (
                <Words
                  initialFilter={wordsHard ? 'difficiles' : 'tous'}
                  onLearnTheme={(t) => {
                    void startLearn(5, t)
                  }}
                  onPracticeHard={() => void startHard()}
                />
              )}
              {tab === 'verbs' && <VerbsScreen />}
              {tab === 'talk' && <TalkList onOpen={setDialogue} />}
              {tab === 'settings' && <SettingsScreen />}
            </main>
            <div className="tabbar">
              <nav aria-label="Navigation principale">
                {(
                  [
                    ['home', 'Accueil', IconHome],
                    ['words', 'Mots', IconBook],
                    ['verbs', 'Verbes', IconLink],
                    ['talk', 'Parler', IconChat],
                    ['settings', 'Réglages', IconGear],
                  ] as const
                ).map(([id, label, Icon]) => (
                  <button key={id} className="tab" aria-current={tab === id ? 'page' : undefined} onClick={() => {
                    setWordsHard(false)
                    setShowProgress(false)
                    setTab(id)
                  }}>
                    <Icon />
                    {label}
                  </button>
                ))}
              </nav>
            </div>
          </div>
        )}
        <TutorSheet />
        <QueuePanel />
      </div>
    </AppContext.Provider>
  )
}
