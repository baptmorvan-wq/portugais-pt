import { useState, useSyncExternalStore } from 'react'
import { isNativeApp } from '../platform/native'
import { applyUpdate, checkForUpdate, IPA_URL, openReinstall, reinstallWanted, subscribeUpdate, updateSnapshot, type BuildInfo } from '../platform/update'

const DISMISS_KEY = 'fala.update.later'
const day = () => new Date().toISOString().slice(0, 10)

function useUpdate() {
  return useSyncExternalStore(subscribeUpdate, updateSnapshot, updateSnapshot)
}

const dateOf = (b: BuildInfo) => new Date(b.time * 1000).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })

/** Accueil (app iPhone) : nouvelle version qui demande de réinstaller l'app avec AltStore. */
export function ReinstallCard() {
  const snap = useUpdate()
  const [later, setLater] = useState(() => localStorage.getItem(DISMISS_KEY) === day())
  const wanted = snap.state.kind === 'reinstall' ? snap.state.version : reinstallWanted()
  if (!isNativeApp() || !wanted || later) return null
  return (
    <div className="card backup-card row spread" style={{ gap: 10, flexWrap: 'wrap' }}>
      <div>
        <b>Nouvelle version de l’app</b>
        <div className="small muted">À installer avec AltStore. Tes progrès restent.</div>
      </div>
      <div className="row" style={{ gap: 8 }}>
        <button
          className="btn ghost small"
          onClick={() => {
            localStorage.setItem(DISMISS_KEY, day())
            setLater(true)
          }}
        >
          Plus tard
        </button>
        <button className="btn small" onClick={openReinstall}>
          Installer
        </button>
      </div>
    </div>
  )
}

/** Réglages (app iPhone) : version en service, recherche de mise à jour, réinstallation. */
export function AppUpdateSetting() {
  const snap = useUpdate()
  const [asked, setAsked] = useState(false)
  if (!isNativeApp()) return null
  const s = snap.state
  const wanted = s.kind === 'reinstall' ? s.version : reinstallWanted()
  const line =
    s.kind === 'checking'
      ? 'Recherche d’une nouvelle version…'
      : s.kind === 'downloading'
        ? `Téléchargement de la nouvelle version (${s.files} fichier${s.files > 1 ? 's' : ''})…`
        : s.kind === 'ready'
          ? `Version du ${dateOf(s.version)} prête : elle s’installe au prochain retour dans l’app.`
          : s.kind === 'uptodate'
            ? 'L’app est à jour.'
            : s.kind === 'offline'
              ? 'Pas de réseau : la recherche se fera plus tard.'
              : s.kind === 'error' && asked
                ? 'Recherche impossible pour l’instant.'
                : ''
  return (
    <>
      <h2>Mises à jour</h2>
      <div className="card stack">
        <div className="small">
          {snap.running ? `Version du ${dateOf(snap.running)} (${snap.running.sha}).` : ''} {line}
          {snap.rolledBack && ' La dernière mise à jour ne démarrait pas : retour à la version précédente.'}
        </div>
        {s.kind === 'ready' ? (
          <button className="btn small" onClick={() => void applyUpdate()}>
            Installer maintenant
          </button>
        ) : (
          <button
            className="btn ghost small"
            disabled={s.kind === 'checking' || s.kind === 'downloading'}
            onClick={() => {
              setAsked(true)
              void checkForUpdate()
            }}
          >
            Rechercher une mise à jour
          </button>
        )}
        {wanted && (
          <>
            <div className="small">
              La version du {dateOf(wanted)} s’installe avec AltStore. Tes progrès restent.
            </div>
            <button className="btn small" onClick={openReinstall}>
              Installer avec AltStore
            </button>
            <a className="small muted" href={IPA_URL}>
              Télécharger le fichier Fala.ipa
            </a>
          </>
        )}
      </div>
    </>
  )
}
