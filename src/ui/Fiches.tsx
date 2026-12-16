// Fiches de révision : fenêtre d'aperçu (avec réponses / à trous, enregistrer l'image) et « Mes fiches ».
import { useEffect, useState, useSyncExternalStore } from 'react'
import type { Fiche } from '../core/fiche'
import { deleteFiche, fichesVersion, listFiches, saveFiche, subscribeFiches } from '../data/fiches'
import { saveImage } from '../data/backupFile'
import { ficheBlob, ficheFileName } from './ficheDraw'
import { Drawn } from './Drawn'
import { Sardi } from './Sardi'

type ViewState = { open: false } | { open: true; fiche?: Fiche; error?: string; seq: number }
let view: ViewState = { open: false }
let seq = 0
const subs = new Set<() => void>()
const emit = () => subs.forEach((f) => f())
const subscribe = (f: () => void) => {
  subs.add(f)
  return () => {
    subs.delete(f)
  }
}

/** Ouvre une fiche déjà rangée. */
export function showFiche(fiche: Fiche) {
  view = { open: true, fiche, seq: ++seq }
  emit()
}

/**
 * Prépare une fiche (tout de suite, ou en attendant Sardi), la range dans « Mes fiches » et l'affiche.
 */
export async function makeFiche(make: Fiche | Promise<Fiche>) {
  const mine = ++seq
  view = { open: true, seq: mine }
  emit()
  try {
    const f = await make
    await saveFiche(f)
    if (view.open && view.seq === mine) {
      view = { open: true, fiche: f, seq: mine }
      emit()
    }
  } catch (e) {
    if (view.open && view.seq === mine) {
      view = { open: true, error: e instanceof Error ? e.message : String(e), seq: mine }
      emit()
    }
  }
}

export function closeFiche() {
  view = { open: false }
  emit()
}

/** Image de la fiche (URL locale), refaite quand la fiche ou la version change. */
function useFicheUrl(f: Fiche | undefined, blanks: boolean): string | null {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!f) return
    let u: string | null = null
    let live = true
    void ficheBlob(f, blanks).then((b) => {
      if (!live) return
      u = URL.createObjectURL(b)
      setUrl(u)
    })
    return () => {
      live = false
      setUrl(null)
      if (u) URL.revokeObjectURL(u)
    }
  }, [f, blanks])
  return url
}

export function FicheViewer() {
  const st = useSyncExternalStore(subscribe, () => view)
  const [blanks, setBlanks] = useState(false)
  const [busy, setBusy] = useState(false)
  const fiche = st.open ? st.fiche : undefined
  const url = useFicheUrl(fiche, blanks)
  useEffect(() => setBlanks(false), [fiche])
  if (!st.open) return null
  const save = async () => {
    if (!fiche) return
    setBusy(true)
    try {
      await saveImage(ficheFileName(fiche, blanks), await ficheBlob(fiche, blanks))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="fiche-backdrop" onClick={closeFiche}>
      <div className="fiche-sheet" role="dialog" aria-label="Fiche de révision" onClick={(e) => e.stopPropagation()}>
        <div className="row spread">
          <div className="segmented" role="tablist" aria-label="Version de la fiche">
            <button role="tab" aria-selected={!blanks} disabled={!fiche} onClick={() => setBlanks(false)}>
              Avec réponses
            </button>
            <button role="tab" aria-selected={blanks} disabled={!fiche} onClick={() => setBlanks(true)}>
              À trous
            </button>
          </div>
          <button className="icon-btn" onClick={closeFiche} aria-label="Fermer">
            <Drawn name="close" />
          </button>
        </div>
        <div className="fiche-frame">
          {st.error ? (
            <div className="notice err" role="alert">
              {st.error}
            </div>
          ) : url ? (
            <img src={url} alt={fiche ? `Fiche : ${fiche.title}` : ''} className="fiche-img" data-testid="fiche-image" />
          ) : (
            <div className="fiche-wait" role="status">
              <Sardi size={84} mood="think" />
              <span>{fiche ? 'Je dessine la fiche…' : 'Sardi prépare ta fiche…'}</span>
            </div>
          )}
        </div>
        {fiche && (
          <div className="stack" style={{ gap: 8 }}>
            <button className="btn block" disabled={busy || !url} onClick={() => void save()}>
              <Drawn name="download" className="ic" />
              Enregistrer l’image
            </button>
            <button
              className="btn ghost small"
              style={{ alignSelf: 'center' }}
              onClick={() => {
                void deleteFiche(fiche.id)
                closeFiche()
              }}
            >
              Supprimer la fiche
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

function Thumb({ f }: { f: Fiche }) {
  const url = useFicheUrl(f, false)
  return (
    <button className="fiche-thumb" onClick={() => showFiche(f)} aria-label={`Ouvrir la fiche ${f.title}`}>
      {url ? <img src={url} alt="" /> : <span className="fiche-thumb-wait" />}
    </button>
  )
}

/** Nombre de fiches rangées (pour afficher le bouton « Mes fiches »). */
export function useFicheCount(): number {
  const v = useSyncExternalStore(subscribeFiches, fichesVersion)
  const [n, setN] = useState(0)
  useEffect(() => {
    void listFiches().then((l) => setN(l.length))
  }, [v])
  return n
}

export function MyFiches({ onBack }: { onBack: () => void }) {
  const v = useSyncExternalStore(subscribeFiches, fichesVersion)
  const [list, setList] = useState<Fiche[] | null>(null)
  useEffect(() => {
    void listFiches().then(setList)
  }, [v])
  return (
    <div className="page">
      <button className="btn ghost small" onClick={onBack}>
        ← Retour
      </button>
      <h1>Mes fiches</h1>
      {list && !list.length && <p className="muted">Reste appuyé sur une explication de Sardi, ou touche « Fiche » dans Conjugaison.</p>}
      <div className="fiche-list">
        {list?.map((f) => (
          <Thumb key={f.id} f={f} />
        ))}
      </div>
    </div>
  )
}
