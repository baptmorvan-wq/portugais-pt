import { applyTheme } from './platform/theme'
import { useCallback, useEffect, useRef, useState } from 'react'
import { loadCatalog, type Catalog } from './data/catalog'
import { exerciseSeconds, getCards, getDifficulties, hardIds, getCustomItems, getSettings, saveSettings, nextNewIds, unfinishedIds, lessonParts, saveSession, DEFAULT_SETTINGS, type Settings } from './data/repo'
import { requestPersistence } from './data/db'
import { createLearnSession, createLesson, createReviewSession, withExtras, type SessionState } from './core/session'
import { flashQuestions, goalQuestions, knownVerbs, lessonVerbItems } from './core/lessonVerbs'
import { EAR_IN_LESSON, earQuestions } from './core/ear'
import { verbData } from './core/verbs'
import { mulberry32 } from './core/rng'
import { EXTRA_SECONDS, lessonCosts, lessonTarget } from './core/lessonTime'
import { listenBlock, pickStrand, sprintQuestions, type ListenBlock, type SprintQ, type Strand } from './core/strand'
import { knownFn, loadStories, todayStory } from './data/stories'
import { verbOf } from './ui/Verbs'
import type { Dialogue } from './core/types'
import { setAudioFiles, setPiperFiles, setSlowFiles } from './platform/tts'
import { startOfflineKeeper } from './platform/offline'
import { startCollecte } from './platform/collecte'
import { hideSplash } from './platform/splash'
import { onWidgetOpen } from './platform/widget'
import { markDataReady } from './platform/startup'
import { startAutoBackup } from './data/autoBackup'
import { haptic, setSoundChoices, sfx } from './platform/feedback'
import { AppContext } from './ui/context'
import { Home } from './ui/Home'
import { SessionScreen } from './ui/Session'
import { SardiFab, TutorSheet } from './ui/Tutor'
import { QueuePanel } from './ui/TutorQueue'
import { Words } from './ui/Words'
import { DialoguePlayer, TalkList } from './ui/Talk'
import { SettingsScreen } from './ui/Settings'
import { IconBook, IconChat, IconGear, IconHome, IconLink } from './ui/icons'
import { VerbsScreen } from './ui/VerbsScreen'
import { ruleFor } from './ui/lessonGoal'
import { advanceGoalTurn, goalTurn, nextVerbPair, pickGoal, practiceCells, recitePairs } from './core/verbGoal'
import { ProgressScreen } from './ui/Progress'
import { FicheViewer, MyFiches } from './ui/Fiches'
import { WeeklyScreen } from './ui/Weekly'
import { StoryReader } from './ui/Story'
import { Outside } from './ui/Outside'
import type { Story } from './core/stories'
import { TutorialLayer, onTutorialNav } from './ui/Tutorial'

type Tab = 'home' | 'words' | 'verbs' | 'talk' | 'settings'
const TAB_LABELS: Record<Tab, string> = { home: 'Accueil', words: 'Mots', verbs: 'Conjugaison', talk: 'Parler', settings: 'Réglages' }

/** Phrases de l'écoute éclair glissée dans une leçon (la partie complète est dans l'onglet Verbes). */
const FLASH_IN_LESSON = 3
/** Questions « Réponds » sur le verbe appris dans une leçon Verbe. */
const GOAL_QUESTIONS = 3
/** Tour du volet du jour (core/strand.ts) : avance d'un cran à chaque leçon. */
const STRAND_TURN = 'fala.strandTurn'

export default function App() {
  const [catalog, setCatalog] = useState<Catalog | null>(null)
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS)
  const soundOn = useRef(settings.sound)
  const hapticsOn = useRef(settings.haptics)
  useEffect(() => {
    soundOn.current = settings.sound
    hapticsOn.current = settings.haptics
  }, [settings.sound, settings.haptics])
  const [error, setError] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>('home')
  const [session, setSessionRaw] = useState<SessionState | null>(null)
  const [sessionKey, setSessionKey] = useState(0)
  const setSession = (s: SessionState | null) => {
    setSessionKey((k) => k + 1)
    setSessionRaw(s)
  }
  const [dialogue, setDialogue] = useState<Dialogue | null>(null)
  const [story, setStory] = useState<Story | null>(null)
  const [outside, setOutside] = useState(false)
  const [homeKey, setHomeKey] = useState(0)
  const [wordsHard, setWordsHard] = useState(false)
  const [showProgress, setShowProgress] = useState(false)
  const [showFiches, setShowFiches] = useState(false)
  const [showWeekly, setShowWeekly] = useState(false)

  const reloadCatalog = useCallback(async () => {
    const c = await loadCatalog(getCustomItems())
    setAudioFiles(c.audio)
    setSlowFiles(c.slow ?? new Set())
    setPiperFiles(c.piper ?? new Set())
    markDataReady()
    setCatalog(c)
  }, [])

  useEffect(() => {
    Promise.all([reloadCatalog(), getSettings().then(setSettings)]).catch((e) => setError(String(e?.message ?? e)))
    void requestPersistence()
    // Hors ligne déjà téléchargé : on le garde complet tout seul (nouveaux mots, nouvelle version).
    startOfflineKeeper()
    // Questions posées à Sardi (si l'utilisateur a accepté) restées sur le téléphone sans réseau.
    startCollecte()
    // Copie automatique des progrès (trousseau + Fichiers sur l'app iPhone, navigateur sur le site).
    startAutoBackup()
    // iOS n'autorise l'audio qu'à la fin d'un toucher (touchend / click), pas au pointerdown :
    // on relance à chaque toucher tant que le son n'est pas actif (il peut être interrompu plus tard).
    const unlock = () => sfx.unlock()
    // Petit clic sur les boutons principaux (sauf « Continuer », qui a son propre son de passage).
    const tap = (e: Event) => {
      const b = (e.target as Element | null)?.closest?.('button.btn')
      if (!b || b.hasAttribute('data-nosfx') || (b as HTMLButtonElement).disabled) return
      if (soundOn.current) sfx.tap()
      if (hapticsOn.current) haptic('tap')
    }
    window.addEventListener('click', tap, { passive: true })
    const evts = ['pointerdown', 'touchend', 'click'] as const
    evts.forEach((e) => window.addEventListener(e, unlock, { passive: true }))
    return () => {
      evts.forEach((e) => window.removeEventListener(e, unlock))
      window.removeEventListener('click', tap)
    }
  }, [reloadCatalog])

  // L'accueil retire l'écran de lancement dès qu'il est affiché ; filet de sécurité pour les autres cas.
  useEffect(() => {
    if (error) hideSplash()
    else if (catalog) setTimeout(hideSplash, 1500)
  }, [catalog, error])

  // Réglages › Didacticiels › Revoir : on emmène l'élève sur la section concernée.
  useEffect(
    () =>
      onTutorialNav((t) => {
        setWordsHard(false)
        setShowProgress(false)
        setShowFiches(false)
        setShowWeekly(false)
        setTab(t)
        window.scrollTo(0, 0)
      }),
    [],
  )

  useEffect(() => {
    setSoundChoices({ success: settings.successSound, pair: settings.pairSound })
  }, [settings.successSound, settings.pairSound])

  useEffect(() => {
    if (settings.theme) applyTheme(settings.theme)
  }, [settings.theme])

  // Widget « Mots difficiles » touché : mini-révision des mots difficiles qui commence par ce mot.
  useEffect(() => {
    if (!catalog) return
    return onWidgetOpen(async (id) => {
      const cards = await getCards()
      const hard = hardIds(await getDifficulties(), cards, catalog)
      const ids = id && catalog.byId.has(id) ? [id, ...hard.filter((h) => h !== id)] : hard
      if (!ids.length) return
      setDialogue(null)
      setStory(null)
      setShowProgress(false)
      setSessionKey((k) => k + 1)
      setSessionRaw(createReviewSession(ids, [], Date.now(), new Set(hard)))
    })
  }, [catalog])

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

  /** Leçon : révisions du jour + mots à retravailler + quelques nouveaux mots. */
  const startLesson = async () => {
    const { parts, hard, maxNew } = await lessonParts(catalog)
    const now = Date.now()
    const cards = await getCards()
    const data = verbData()
    const known = knownVerbs(catalog.items, cards, data, verbOf)
    const rng = mulberry32(now & 0xffffffff)
    // Volet du jour (core/strand.ts) : un bloc court par leçon, à tour de rôle — écouter une
    // histoire, l'oreille portugaise, un sprint de mots solides, l'écoute éclair des verbes.
    const ear = earQuestions(catalog.items, cards, EAR_IN_LESSON, rng)
    const sprint = sprintQuestions(catalog.items, cards, rng)
    let listen: ListenBlock | null = null
    try {
      const stories = await loadStories()
      const isKnown = knownFn(cards, catalog)
      const today = await todayStory(stories, isKnown).catch(() => null)
      listen = listenBlock(stories, isKnown, rng, today?.id)
    } catch {
      // Hors ligne sans histoires en cache : le volet passe son tour.
    }
    // Objectif de la leçon (19/12) : un verbe à un temps, ou de nouveaux mots, à tour de rôle.
    const goal = pickGoal(goalTurn(), nextVerbPair(data, known, cards), maxNew)
    const learn = goal.kind === 'verb' ? { pair: { inf: goal.inf, tense: goal.tense }, rule: ruleFor(data, goal) } : undefined
    const recite = recitePairs(data, known, cards)
    // Les questions « Réponds » : sur le verbe du jour (juste appris), sinon une forme déjà récitée à revoir.
    const verbs =
      goal.kind === 'verb'
        ? goalQuestions(data, goal.inf, goal.tense, GOAL_QUESTIONS, rng).map((item) => ({ item, isNew: false }))
        : lessonVerbItems(data, known, cards, rng, new Date(), practiceCells(data, known, cards))
    // Le volet du jour seulement dans les leçons sans verbe à apprendre (la place va au verbe).
    const ready: Record<Strand, boolean> = { ecoute: !!listen, oreille: ear.length > 0, sprint: !!sprint, eclair: known.length >= 2 }
    const turn = Number(localStorage.getItem(STRAND_TURN) ?? '0') || 0
    const strand = goal.kind === 'verb' ? null : pickStrand(turn, (x) => ready[x])
    const flash = strand === 'eclair' ? flashQuestions(data, known, FLASH_IN_LESSON, rng) : null
    // Leçon calibrée en temps (core/lessonTime.ts) : ≈ 5 min en moyenne, de 3 min 30 à 6 min 30.
    // Les blocs hors mots comptent dans ce temps ; les mots remplissent le reste.
    const fixed =
      (learn ? EXTRA_SECONDS.learn : 0) +
      recite.length * EXTRA_SECONDS.recite +
      verbs.length * EXTRA_SECONDS.verb +
      (flash?.length ?? 0) * EXTRA_SECONDS.flashPerQ +
      (strand === 'oreille' ? ear.length * EXTRA_SECONDS.earPerQ : 0) +
      (strand === 'ecoute' && listen ? listen.qs.length * EXTRA_SECONDS.listenPerQ : 0) +
      (strand === 'sprint' && sprint ? EXTRA_SECONDS.sprint : 0)
    const costs = lessonCosts(await exerciseSeconds().catch(() => undefined))
    // Plafond du jour, et consolidation des mots récents d'abord (core/consolidate.ts) :
    // sans nouveaux mots permis, la leçon est de la révision et de l'entraînement.
    let s = createLesson(parts, now, hard, maxNew, { seconds: lessonTarget(rng), costs, fixed }, goal.kind === 'words' ? goal.n : 0)
    if (!s.items.length && !s.pending.length && !learn && !recite.length) return
    if (strand) localStorage.setItem(STRAND_TURN, String(turn + 1))
    advanceGoalTurn()
    s = withExtras(s, verbs, flash, strand === 'oreille' ? ear : null, {
      ...(strand === 'ecoute' && listen ? { listen } : {}),
      ...(strand === 'sprint' && sprint ? { sprint: sprint as SprintQ[] } : {}),
      ...(learn ? { learn } : {}),
      ...(recite.length ? { recite } : {}),
    })
    // Leçon Mots : l'objectif annonce le nombre de mots vraiment prévus (5 le tout premier jour).
    s = { ...s, goal: goal.kind === 'words' && s.pending.length ? { ...goal, n: s.pending.length } : goal }
    await saveSession(s)
    setSession(s)
  }
  /** Séance dédiée aux mots difficiles, même s'ils ne sont pas encore à réviser. */
  const startHard = async () => {
    const cards = await getCards()
    const ids = hardIds(await getDifficulties(), cards, catalog)
    if (ids.length) setSession(createReviewSession(ids, [], Date.now(), new Set(ids)))
  }
  const startLearn = async (target: number, theme?: string) => {
    const cards = await getCards()
    const ids = nextNewIds(cards, catalog, Number.isFinite(target) ? target : 10, theme ? { theme } : {})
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
            onStartLesson={() => void startLesson()}
          />
        ) : dialogue ? (
          <DialoguePlayer dialogue={dialogue} onBack={() => setDialogue(null)} />
        ) : outside ? (
          <Outside onBack={() => setOutside(false)} />
        ) : story ? (
          <StoryReader
            key={story.id}
            story={story}
            onOpen={setStory}
            onBack={() => {
              setStory(null)
              setHomeKey((k) => k + 1)
            }}
          />
        ) : (
          <div className="app">
            <main>
              {showFiches && <MyFiches onBack={() => setShowFiches(false)} />}
              {!showFiches && tab === 'home' && showWeekly && (
                <WeeklyScreen
                  onBack={() => {
                    setShowWeekly(false)
                    setHomeKey((k) => k + 1)
                  }}
                  onPractice={(ids) => {
                    setShowWeekly(false)
                    if (ids.length) setSession(createReviewSession(ids, [], Date.now(), new Set(ids)))
                  }}
                  onLesson={() => {
                    setShowWeekly(false)
                    void startLesson()
                  }}
                  onSettings={() => {
                    setShowWeekly(false)
                    setTab('settings')
                    window.scrollTo(0, 0)
                  }}
                />
              )}
              {!showFiches && tab === 'home' && !showWeekly && showProgress && <ProgressScreen onBack={() => setShowProgress(false)} onHard={() => void startHard()} />}
              {!showFiches && tab === 'home' && !showWeekly && !showProgress && (
                <Home
                  key={homeKey}
                  onLesson={() => void startLesson()}
                  onResume={(s) => setSession(s)}
                  onTalk={() => setTab('talk')}
                  onHard={() => void startHard()}
                  onShowHard={() => {
                    setWordsHard(true)
                    setTab('words')
                  }}
                  onFiches={() => {
                    setShowFiches(true)
                    window.scrollTo(0, 0)
                  }}
                  onProgress={() => {
                    setShowProgress(true)
                    window.scrollTo(0, 0)
                  }}
                  onWeekly={() => {
                    setShowWeekly(true)
                    window.scrollTo(0, 0)
                  }}
                  onStory={setStory}
                  onOutside={() => {
                    setOutside(true)
                    window.scrollTo(0, 0)
                  }}
                />
              )}
              {!showFiches && tab === 'words' && (
                <Words
                  initialFilter={wordsHard ? 'difficiles' : 'tous'}
                  onLearnTheme={(t) => {
                    void startLearn(5, t)
                  }}
                  onPracticeHard={() => void startHard()}
                />
              )}
              {!showFiches && tab === 'verbs' && (
                <VerbsScreen
                  onFiches={() => {
                    setShowFiches(true)
                    window.scrollTo(0, 0)
                  }}
                />
              )}
              {!showFiches && tab === 'talk' && <TalkList onOpen={setDialogue} />}
              {!showFiches && tab === 'settings' && <SettingsScreen />}
            </main>
            <SardiFab context={`L’élève est sur l’écran « ${TAB_LABELS[tab]}${tab === 'home' && showWeekly ? ' › Bilan de la semaine' : tab === 'home' && showProgress ? ' › Tes progrès' : ''} » de l’app et pose une question générale.`} />
            <div className="tabbar">
              <nav aria-label="Navigation principale">
                {(
                  [
                    ['home', 'Accueil', IconHome],
                    ['words', 'Mots', IconBook],
                    ['verbs', 'Conjugaison', IconLink],
                    ['talk', 'Parler', IconChat],
                    ['settings', 'Réglages', IconGear],
                  ] as const
                ).map(([id, label, Icon]) => (
                  <button key={id} className="tab" aria-current={tab === id ? 'page' : undefined} onClick={() => {
                    setWordsHard(false)
                    setShowProgress(false)
                    setShowFiches(false)
                    setShowWeekly(false)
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
        <FicheViewer />
        <QueuePanel />
        <TutorialLayer />
      </div>
    </AppContext.Provider>
  )
}
