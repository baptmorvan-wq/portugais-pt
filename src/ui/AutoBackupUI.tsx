// Sauvegarde automatique : carte « Tes progrès sont retrouvés » (app vide après une réinstallation)
// et rubrique des Réglages (dernière copie, copies disponibles, restauration).
import { useEffect, useState } from 'react'
import { autoBackup, dismissRestore, lastAutoBackup, listBackups, restoreBackup, restoreCandidate, type BackupMeta, type LastAuto } from '../data/autoBackup'
import { isNativeApp } from '../platform/native'
import { Sardi } from './Sardi'

const PLACE: Record<BackupMeta['place'], string> = {
  trousseau: 'trousseau de l’iPhone',
  fichiers: 'Fichiers',
  navigateur: 'navigateur',
}

function when(ms: number, now = Date.now()): string {
  const d = new Date(ms)
  const hm = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
  const day = (t: number) => new Date(t).toDateString()
  if (day(ms) === day(now)) return `aujourd’hui à ${hm}`
  if (day(ms) === day(now - 86400000)) return `hier à ${hm}`
  return `le ${d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })} à ${hm}`
}

const words = (n: number) => (n < 0 ? '' : ` · ${n} mot${n > 1 ? 's' : ''}`)

/** Sur l'accueil, seulement si l'app est vide et qu'une copie existe. */
export function RestoreCard() {
  const [cand, setCand] = useState<BackupMeta | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    void restoreCandidate().then(setCand).catch(() => undefined)
  }, [])
  if (!cand) return null
  return (
    <section className="card restore-card" role="dialog" aria-label="Progrès retrouvés">
      <div className="row" style={{ gap: 12, alignItems: 'center' }}>
        <Sardi size={56} bubbles={false} />
        <div>
          <b>Tes progrès sont retrouvés</b>
          <div className="small muted">
            Copie {when(cand.at)}
            {words(cand.learned)}
          </div>
        </div>
      </div>
      {err && <div className="notice err small">{err}</div>}
      <div className="row" style={{ gap: 8, marginTop: 12, justifyContent: 'flex-end' }}>
        <button
          className="btn ghost small"
          disabled={busy}
          onClick={() => {
            dismissRestore()
            setCand(null)
          }}
        >
          Repartir de zéro
        </button>
        <button
          className="btn small"
          disabled={busy}
          onClick={async () => {
            setBusy(true)
            try {
              await restoreBackup(cand)
              location.reload()
            } catch (e) {
              setErr((e as Error).message)
              setBusy(false)
            }
          }}
        >
          Les remettre
        </button>
      </div>
    </section>
  )
}

/** Rubrique « Sauvegarde automatique » des Réglages. */
export function AutoBackupSetting() {
  const [last, setLast] = useState<LastAuto | null>(() => lastAutoBackup())
  const [list, setList] = useState<BackupMeta[] | null>(null)
  const [open, setOpen] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  useEffect(() => {
    // Une copie fraîche en ouvrant les Réglages (rien si elle est récente et que rien n'a changé).
    void autoBackup().then((r) => r && setLast(r))
  }, [])
  useEffect(() => {
    if (open) void listBackups().then(setList)
  }, [open, last])
  return (
    <div className="stack" style={{ gap: 8 }}>
      <div className="small">
        <b>Sauvegarde automatique</b> :{' '}
        {last ? (
          <>
            dernière copie {when(last.at)}
            {words(last.learned)}.
          </>
        ) : (
          'la première copie se fera dès ton premier mot appris.'
        )}{' '}
        {isNativeApp()
          ? 'Elle est gardée dans le trousseau de l’iPhone (même si l’app est supprimée) et dans Fichiers > Sur mon iPhone > Fala.'
          : 'Elle est gardée dans ce navigateur. Pour un autre appareil, exporte une sauvegarde.'}
      </div>
      <button className="btn ghost small" onClick={() => setOpen((o) => !o)}>
        {open ? 'Masquer les copies' : 'Revenir à une copie'}
      </button>
      {open && (
        <div className="stack" style={{ gap: 6 }}>
          {list === null && <div className="small muted">…</div>}
          {list?.length === 0 && <div className="small muted">Aucune copie pour l’instant.</div>}
          {list?.map((m) => (
            <div key={m.place + m.id} className="row spread small" style={{ gap: 8 }}>
              <span>
                {when(m.at)}
                {words(m.learned)} <span className="muted">({PLACE[m.place]})</span>
              </span>
              <button
                className="btn ghost small"
                onClick={async () => {
                  if (!confirm(`Remplacer ta progression actuelle par la copie ${when(m.at)} ?`)) return
                  try {
                    await restoreBackup(m)
                    location.reload()
                  } catch (e) {
                    setMsg((e as Error).message)
                  }
                }}
              >
                Remettre
              </button>
            </div>
          ))}
          {msg && <div className="notice err small">{msg}</div>}
        </div>
      )}
    </div>
  )
}
