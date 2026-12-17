import { ShareQuestionsSetting, TutorKeySetting } from './Tutor'
import { useEffect, useRef, useState } from 'react'
import { exportCSV, importCustomCSV, importJSON } from '../data/backup'
import { saveFile, saveFullBackup } from '../data/backupFile'
import { db, requestPersistence } from '../data/db'
import { NEW_PER_DAY_CHOICES, type Settings as S } from '../data/repo'
import { audioStatus, ptVoices, speak } from '../platform/tts'
import { sttSupported } from '../platform/stt'
import { recorderSupported } from '../platform/recorder'
import { PAIR_SOUNDS, SUCCESS_SOUNDS, preloadAllSounds, sfx, soundDiagnostics, vibrationSupported } from '../platform/feedback'
import { useApp } from './context'
import { isNativeApp } from '../platform/native'
import { AppUpdateSetting } from './AppUpdate'
import { clearOfflineAudio, downloadOffline, offlineStatus, offlineSupported, offlineWanted, subscribeOffline, type OfflineStatus, type Progress } from '../platform/offline'
import { useOnline } from './useOnline'
import { Drawn } from './Drawn'
import { AutoBackupSetting } from './AutoBackupUI'
import { dismissRestore } from '../data/autoBackup'
import { lastStartups, swBuild } from '../platform/startup'
import { savedTheme } from '../platform/theme'
import { notifPermission, notifPrefs, notifSupported, resyncNotifications, sendSample, type NotifPermission } from '../platform/notify'
import { TutorialSettings } from './Tutorial'
import { LESSON_TIMES, WORDS_PER_DAY_CHOICES, type NotifPrefs } from '../core/notifications'

/** Durée des dernières ouvertures (pour vérifier sur le téléphone que l'app s'ouvre vite). */
function StartupInfo() {
  const [build, setBuild] = useState<string | null>(null)
  useEffect(() => void swBuild().then(setBuild), [])
  const runs = lastStartups()
  if (!runs.length) return null
  const s = (ms: number) => (ms / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 }) + ' s'
  const v = build && !Number.isNaN(Date.parse(build)) ? new Date(build).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : null
  return (
    <div>
      Ouverture : {runs.map((r) => s(r.home)).join(' · ')} (données {s(runs[0].data)}){runs[0].sw || isNativeApp() ? '' : ', sans cache'}
      {v && <> · version du {v}</>}
    </div>
  )
}

function SoundChooser() {
  const { settings, updateSettings } = useApp()
  const [info, setInfo] = useState<string | null>(null)
  useEffect(() => preloadAllSounds(), [])
  const row = (label: string, opts: readonly { id: string; label: string }[], value: string, key: 'successSound' | 'pairSound', play: (id: string) => void) => (
    <div className="setting" style={{ display: 'block' }}>
      <div style={{ fontWeight: 700, marginBottom: 8 }}>{label}</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {opts.map((o) => (
          <button
            key={o.id}
            className={`btn small ${value === o.id ? '' : 'ghost'}`}
            aria-pressed={value === o.id}
            onClick={() => {
              play(o.id)
              updateSettings({ [key]: o.id })
              setTimeout(() => {
                const d = soundDiagnostics()
                setInfo(`Contexte : ${d.context} · sons prêts : ${d.loaded} · dernier son : ${d.lastPath ?? 'aucun'}${d.loadError ? ' · erreur : ' + d.loadError : ''}`)
              }, 300)
            }}
          >
            {value === o.id ? '✓ ' : <Drawn name="play" className="ic" />}
            {o.label}
          </button>
        ))}
      </div>
    </div>
  )
  return (
    <>
      {row('Son de bonne réponse', SUCCESS_SOUNDS, settings.successSound, 'successSound', sfx.previewSuccess)}
      {row('Son « paire trouvée » (Associer)', PAIR_SOUNDS, settings.pairSound, 'pairSound', sfx.previewPair)}
      <div className="setting">
        <div className="small muted">
          Touche un son pour l’écouter et le choisir.{isNativeApp() ? ' Rien ? Monte le volume.' : ' Rien ? Monte le volume et vérifie le bouton silencieux.'} {info}
        </div>
      </div>
    </>
  )
}

function OfflineSetting() {
  const online = useOnline()
  const [st, setSt] = useState<OfflineStatus | null>(null)
  const [prog, setProg] = useState<Progress | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const refresh = () => offlineStatus().then(setSt).catch(() => undefined)
  useEffect(() => {
    refresh()
    return subscribeOffline(refresh)
  }, [])
  if (isNativeApp())
    return (
      <div className="small">
        <Drawn name="ok" className="ic" />
        Tout est déjà dans l’app, voix comprises : elle marche sans réseau, rien à télécharger.
      </div>
    )
  if (!offlineSupported()) return <div className="small muted">Ce navigateur ne permet pas le mode hors ligne.</div>
  const busy = !!prog && prog.done < prog.total
  const ready = !!st && st.app && st.audioTotal > 0 && st.audioCached >= st.audioTotal
  const mb = st ? Math.max(1, Math.round((st.audioTotal * 14) / 1024)) : 17
  const run = async () => {
    setErr(null)
    try {
      const p = await downloadOffline(setProg)
      if (p.failed) setErr(`${p.failed} fichier(s) n’ont pas pu être téléchargés. Relance le téléchargement pour les récupérer.`)
    } catch (e) {
      setErr((e as Error).message)
    }
    setProg(null)
    refresh()
  }
  return (
    <>
      <div className="small">
        {ready ? (
          <>
            <Drawn name="ok" className="ic" />Prête hors ligne : l’app et ses {st?.audioTotal} enregistrements sont sur ce téléphone. Ils y restent quand tu fermes l’app, et se
            complètent tout seuls dès que tu as du réseau (nouveaux mots, nouvelle version).
          </>
        ) : st ? (
          <>
            L’app {st.app ? 'est enregistrée' : 'n’est pas encore enregistrée'} sur ce téléphone · audio : {st.audioCached} / {st.audioTotal}.
            {offlineWanted() && online && ' Le complément se télécharge tout seul.'}
          </>
        ) : (
          'Vérification…'
        )}
        <br />
        <span className="muted">
          Hors ligne, tout marche : révisions, apprentissage, conversations, audio. Sardi garde tes questions (écrites ou au micro) et y
          répond quand le réseau revient. Pour les exercices oraux, si la reconnaissance vocale de l’iPhone ne répond pas sans réseau,
          l’enregistrement prend le relais. Ta progression est toujours enregistrée sur le téléphone.
        </span>
      </div>
      {busy && prog && (
        <div className="stack" style={{ gap: 4 }}>
          <progress max={prog.total} value={prog.done} style={{ width: '100%' }} />
          <div className="small muted">
            {prog.done} / {prog.total} fichiers
          </div>
        </div>
      )}
      {err && <div className="notice err small">{err}</div>}
      <button className="btn small" disabled={busy || !online} onClick={run}>
        {!online ? 'Connecte-toi pour télécharger' : ready ? 'Mettre à jour le hors ligne' : `Télécharger pour le hors ligne (≈ ${mb} Mo)`}
      </button>
      {st && st.audioCached > 0 && !busy && (
        <button
          className="btn ghost small"
          onClick={async () => {
            await clearOfflineAudio()
            refresh()
          }}
        >
          Supprimer l’audio téléchargé
        </button>
      )}
    </>
  )
}

function Toggle({ label, desc, value, onChange }: { label: string; desc?: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="setting">
      <div>
        <div style={{ fontWeight: 700 }}>{label}</div>
        {desc && <div className="small muted">{desc}</div>}
      </div>
      <button className="toggle" role="switch" aria-checked={value} aria-label={label} onClick={() => onChange(!value)} />
    </div>
  )
}

/** Notifications de l'app iPhone : rappel de la leçon, mots difficiles, dernière chance du soir. */
function NotifSettings() {
  const { settings, updateSettings, catalog } = useApp()
  const prefs = notifPrefs(settings.notif)
  const [perm, setPerm] = useState<NotifPermission | null>(null)
  const [sent, setSent] = useState<string | null>(null)
  useEffect(() => void notifPermission().then(setPerm), [])
  const set = (patch: Partial<NotifPrefs>) => {
    updateSettings({ notif: { ...prefs, ...patch } })
    // Le réglage est enregistré juste avant : on reprogramme ensuite.
    setTimeout(() => void resyncNotifications(catalog), 300)
  }
  const hhmm = (m: number) => `${Math.floor(m / 60)} h${m % 60 ? String(m % 60).padStart(2, '0') : ''}`
  return (
    <>
      <h2>Notifications</h2>
      <div className="list-card">
        {perm === 'denied' && (
          <div className="setting">
            <div className="small">Les notifications de Fala sont coupées sur l’iPhone : Réglages › Notifications › Fala › Autoriser.</div>
          </div>
        )}
        <div className="setting">
          <div>
            <div style={{ fontWeight: 700 }}>Mots difficiles par jour</div>
            <div className="small muted">Le mot et sa traduction, pour le croiser plus souvent.</div>
            <div className="chips" style={{ marginTop: 6 }}>
              {WORDS_PER_DAY_CHOICES.map((n) => (
                <button key={n} className="chip" aria-pressed={prefs.wordsPerDay === n} onClick={() => set({ wordsPerDay: n })}>
                  {n === 0 ? 'Aucun' : n}
                </button>
              ))}
            </div>
          </div>
        </div>
        <Toggle label="Rappel de la leçon" desc="Seulement si la leçon du jour n’est pas faite." value={prefs.lesson} onChange={(v) => set({ lesson: v })} />
        {prefs.lesson && (
          <div className="setting">
            <div className="chips">
              {LESSON_TIMES.map((m) => (
                <button key={m} className="chip" aria-pressed={prefs.lessonAt === m} onClick={() => set({ lessonAt: m })}>
                  {hhmm(m)}
                </button>
              ))}
            </div>
          </div>
        )}
        <Toggle label="Dernière chance" desc="À 22 h, Sardi se fâche si ta série va s’arrêter." value={prefs.lastChance} onChange={(v) => set({ lastChance: v })} />
        <div className="setting">
          <button
            className="btn ghost small"
            onClick={async () => {
              const ok = await sendSample(catalog)
              setPerm(await notifPermission())
              setSent(ok ? 'Arrive dans 5 secondes.' : 'Autorise d’abord les notifications de Fala.')
            }}
          >
            Recevoir un exemple
          </button>
          {sent && <span className="small muted">{sent}</span>}
        </div>
      </div>
    </>
  )
}

export function SettingsScreen() {
  const { settings, updateSettings, catalog, reloadCatalog } = useApp()
  const [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(null)
  const [persisted, setPersisted] = useState<boolean | null>(null)
  const [voices, setVoices] = useState(ptVoices())
  const jsonInput = useRef<HTMLInputElement>(null)
  const csvInput = useRef<HTMLInputElement>(null)
  const status = audioStatus()
  const standalone = isNativeApp() || (typeof window !== 'undefined' && (window.matchMedia?.('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone))

  useEffect(() => {
    requestPersistence().then(setPersisted)
    const t = setTimeout(() => setVoices(ptVoices()), 600)
    return () => clearTimeout(t)
  }, [])

  const set = (patch: Partial<S>) => updateSettings(patch)
  const today = new Date().toISOString().slice(0, 10)

  const onImportJSON = async (f: File) => {
    try {
      if (!confirm('Remplacer toute ta progression actuelle par celle du fichier ?')) return
      const r = await importJSON(await f.text())
      await reloadCatalog()
      setMsg({ text: `Sauvegarde restaurée : ${r.cards} mot(s), ${r.custom} mot(s) personnel(s).` })
    } catch (e) {
      setMsg({ text: (e as Error).message, err: true })
    }
  }
  const onImportCSV = async (f: File) => {
    try {
      const n = await importCustomCSV(await f.text(), catalog)
      await reloadCatalog()
      setMsg({ text: `${n} mot(s) ajouté(s) à « mes mots ». Ils arriveront dans tes sessions d’apprentissage.` })
    } catch (e) {
      setMsg({ text: (e as Error).message, err: true })
    }
  }

  return (
    <div className="page">
      <h1>Réglages</h1>
      {msg && <div className={`notice ${msg.err ? 'err' : 'info'}`} role="status">{msg.text}</div>}

      <h2>Expérience</h2>
      <div className="list-card">
        <Toggle label="Sons" desc="Petits sons de réussite et d’erreur" value={settings.sound} onChange={(v) => set({ sound: v })} />
        {settings.sound && <SoundChooser />}
        <Toggle
          label="Vibrations"
          desc={vibrationSupported() ? 'Petites vibrations avec les sons : réponses, séries, fin de séance' : 'Safari sur iPhone ne permet pas de faire vibrer le téléphone depuis une app web. Ce réglage fonctionne sur Android.'}
          value={settings.haptics}
          onChange={(v) => set({ haptics: v })}
        />
        {!vibrationSupported() && (
          <Toggle
            label="Tic haptique iPhone (expérimental)"
            desc="Léger tic quand tu touches une réponse, le même pour une bonne ou une mauvaise. Astuce non officielle d’iOS 18+, qui peut ne pas marcher sur ton iPhone."
            value={settings.iosHaptic}
            onChange={(v) => set({ iosHaptic: v })}
          />
        )}
        <div className="setting">
          <div>
            <div style={{ fontWeight: 700 }}>Mode jour</div>
            <div className="small muted">Oui : fond clair. Non : fond sombre. Auto : comme l’iPhone.</div>
            <div className="chips" style={{ marginTop: 6 }}>
              {([['light', 'Oui'], ['dark', 'Non'], ['auto', 'Auto']] as const).map(([v, label]) => (
                <button key={v} className="chip" aria-pressed={(settings.theme ?? savedTheme()) === v} onClick={() => set({ theme: v })}>
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>
        <Toggle label="Animations" desc="Confettis, transitions, secousses" value={settings.animations} onChange={(v) => set({ animations: v })} />
        <Toggle label="Avancer automatiquement" desc="Passe tout seul à la suite après une bonne réponse simple (jamais quand il y a une explication à lire). Désactivé : tu appuies sur Continuer." value={settings.autoAdvance} onChange={(v) => set({ autoAdvance: v })} />
        <Toggle label="Exercices à l’oral" desc="Prononcer des mots (micro)" value={settings.speechExercises} onChange={(v) => set({ speechExercises: v })} />
        <Toggle label="Exercices au clavier" desc="Rares, seulement pour les mots bien connus" value={settings.typingExercises} onChange={(v) => set({ typingExercises: v })} />
        <div className="setting">
          <div>
            <div style={{ fontWeight: 700 }}>Nouveaux mots par jour</div>
            <div className="chips" style={{ marginTop: 6 }}>
              {NEW_PER_DAY_CHOICES.map((n) => (
                <button key={n} className="chip" aria-pressed={settings.newPerDay === n} onClick={() => set({ newPerDay: n })}>
                  {n}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {notifSupported() && <NotifSettings />}

      <h2>Audio</h2>
      <div className="card stack">
        <div className="small">
          {status.files > 0 ? (
            <><Drawn name="ok" className="ic" />{status.files} enregistrements en voix neuronale portugaise (Portugal).</>
          ) : (
            <>Pas encore d’enregistrements pré-générés : l’app utilise la voix de ton téléphone.</>
          )}
          <br />
          {voices.length ? (
            <>Voix pt-PT de l’appareil (secours) : {voices.map((v) => v.name).join(', ')}.</>
          ) : (
            <>Aucune voix pt-PT trouvée sur l’appareil. Sur iPhone : Réglages › Accessibilité › Contenu énoncé › Voix › Portugais (Portugal).</>
          )}
        </div>
        {voices.length > 1 && (
          <select className="search" value={settings.voiceURI ?? ''} onChange={(e) => set({ voiceURI: e.target.value || undefined })} aria-label="Voix de secours">
            <option value="">Voix par défaut</option>
            {voices.map((v) => (
              <option key={v.voiceURI} value={v.voiceURI}>
                {v.name}
              </option>
            ))}
          </select>
        )}
        <div>
          <div style={{ fontWeight: 700 }}>Vitesse ralentie</div>
          <div className="chips" style={{ marginTop: 6 }}>
            {[0.6, 0.7, 0.8].map((r) => (
              <button key={r} className="chip" aria-pressed={settings.slowRate === r} onClick={() => set({ slowRate: r })}>
                ×{r}
              </button>
            ))}
          </div>
        </div>
        <button className="btn ghost small" onClick={() => speak('Olá! Tudo bem? Vamos aprender português.', { voiceURI: settings.voiceURI })}>
          Tester la voix
        </button>
        <div className="small muted">
          Reconnaissance vocale : {sttSupported() ? 'disponible (dictée de l’appareil)' : 'non disponible'} · Enregistrement :{' '}
          {recorderSupported() ? 'disponible' : 'non disponible'}. La reconnaissance vérifie les mots prononcés, pas l’accent.
        </div>
      </div>

      {!isNativeApp() && (
        <>
          <h2>Hors ligne</h2>
          <div className="card stack">
            <OfflineSetting />
          </div>
        </>
      )}

      <h2>Sardi, ta tutrice</h2>
      <div className="card stack">
        <TutorKeySetting />
        <ShareQuestionsSetting />
      </div>

      <TutorialSettings />

      <h2>Mes données</h2>
      <div className="card stack">
        <AutoBackupSetting />
        <div className="small">
          Ta progression est enregistrée sur ce téléphone.{' '}
          {isNativeApp() ? '' : persisted ? 'Le stockage est protégé contre l’effacement automatique.' : 'Installe l’app sur l’écran d’accueil pour protéger le stockage.'}
          {!standalone && ' Attention : Safari et l’app installée ont chacun leurs données.'}
        </div>
        <button className="btn ghost small" onClick={() => void saveFullBackup()}>
          Exporter une sauvegarde complète (JSON)
        </button>
        <button className="btn ghost small" onClick={async () => saveFile(`fala-vocabulaire-${today}.csv`, await exportCSV(catalog), 'text/csv')}>
          Exporter mon vocabulaire (CSV)
        </button>
        <button className="btn ghost small" onClick={() => jsonInput.current?.click()}>
          Restaurer une sauvegarde (JSON)
        </button>
        <button className="btn ghost small" onClick={() => csvInput.current?.click()}>
          Ajouter mes propres mots (CSV)
        </button>
        <div className="small muted">
          CSV : colonnes <code>francais;portugais;exemple_pt;exemple_fr;themes;niveau</code> (seules les deux premières sont obligatoires). Astuce :
          enregistre tes sauvegardes dans iCloud Drive pour les retrouver sur un autre appareil.
        </div>
        <input ref={jsonInput} type="file" accept=".json,application/json" hidden onChange={(e) => e.target.files?.[0] && onImportJSON(e.target.files[0])} />
        <input ref={csvInput} type="file" accept=".csv,text/csv,text/plain" hidden onChange={(e) => e.target.files?.[0] && onImportCSV(e.target.files[0])} />
      </div>

      {!isNativeApp() && (
        <>
          <h2>Installer sur l’iPhone</h2>
          <div className="card small">
            {standalone ? (
              <><Drawn name="ok" className="ic" />L’app est installée sur ton écran d’accueil.</>
            ) : (
              <ol style={{ margin: 0, paddingLeft: 20 }}>
                <li>Ouvre cette page dans Safari.</li>
                <li>Touche le bouton Partager (carré avec une flèche).</li>
                <li>Choisis « Sur l’écran d’accueil », vérifie que « Ouvrir comme app web » est activé, puis « Ajouter ».</li>
              </ol>
            )}
          </div>
        </>
      )}

      <AppUpdateSetting />

      <h2>À propos</h2>
      <div className="card small muted stack">
        <div>
          Fala · {catalog.items.length} mots et expressions, {catalog.dialogues.length} conversations. Portugais européen uniquement.
        </div>
        <div>
          Révisions : algorithme FSRS (ts-fsrs, licence MIT). Voix : synthèse neuronale Microsoft (pt-PT), générée à l’avance. Ordre du vocabulaire
          vérifié avec les fréquences de FrequencyWords (H. Dave, CC BY-SA 4.0, sous-titres OpenSubtitles).
        </div>
        <StartupInfo />
        <button
          className="btn coral small"
          onClick={async () => {
            if (!confirm('Effacer toute ta progression ? Exporte une sauvegarde avant si tu veux la garder.')) return
            await db.delete()
            // Effacé exprès : ne pas proposer de remettre les progrès au prochain démarrage.
            dismissRestore()
            location.reload()
          }}
        >
          Tout effacer
        </button>
      </div>
    </div>
  )
}
