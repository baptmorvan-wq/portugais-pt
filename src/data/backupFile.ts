// Sauvegarde dans un fichier (Fichiers de l'iPhone via le partage, sinon téléchargement)
// et rappel hebdomadaire : tout est sur le téléphone, un stockage vidé effacerait l'historique.
import { exportJSON } from './backup'
import { isNativeApp, shareFileNative, shareImageNative } from '../platform/native'
import { lastAutoBackup } from './autoBackup'

const KEY = 'fala.lastBackup'
/** Rappel de sauvegarde au bout de 7 jours. */
export const BACKUP_EVERY_DAYS = 7

export function lastBackup(): number | null {
  try {
    const v = Number(localStorage.getItem(KEY))
    return v > 0 ? v : null
  } catch {
    return null
  }
}

function markBackup(now = Date.now()) {
  try {
    localStorage.setItem(KEY, String(now))
  } catch {
    /* rien */
  }
}

/**
 * Faut-il rappeler la sauvegarde ? Pas avant d'avoir de quoi perdre (`learned` mots appris),
 * puis tous les 7 jours. Sans sauvegarde connue, le compte part du premier affichage.
 */
export function backupDue(learned: number, now = Date.now()): boolean {
  if (learned < 10) return false
  // App iPhone : la copie automatique du trousseau survit à la suppression de l'app, le rappel est inutile
  // tant qu'elle marche (moins de 3 jours).
  const auto = lastAutoBackup()
  if (auto?.safe && now - auto.at < 3 * 86400000) return false
  const last = lastBackup()
  if (last === null) {
    markBackup(now - (BACKUP_EVERY_DAYS - 1) * 86400000)
    return false
  }
  return now - last >= BACKUP_EVERY_DAYS * 86400000
}

/** Enregistre une image (feuille de partage : Photos, Fichiers… ; sinon téléchargement). */
export async function saveImage(name: string, blob: Blob): Promise<boolean> {
  if (isNativeApp()) return shareImageNative(name, blob)
  const file = new File([blob], name, { type: blob.type || 'image/png' })
  const nav = navigator as Navigator & { canShare?: (d: { files: File[] }) => boolean }
  if (nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file] })
      return true
    } catch (e) {
      if ((e as Error)?.name === 'AbortError') return false
    }
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(file)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
  return true
}

/** Enregistre un fichier. Renvoie false si la personne a annulé le partage et que rien n'a pu être proposé. */
export async function saveFile(name: string, content: string, type: string): Promise<boolean> {
  if (isNativeApp()) return shareFileNative(name, content)
  const file = new File([content], name, { type })
  const nav = navigator as Navigator & { canShare?: (d: { files: File[] }) => boolean }
  if (nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], title: name })
      return true
    } catch (e) {
      if ((e as Error)?.name === 'AbortError') return false
      /* partage impossible : on tente le téléchargement */
    }
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(file)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
  return true
}

function todayKey(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** Sauvegarde complète (JSON) ; le rappel repart pour 7 jours si elle a abouti. */
export async function saveFullBackup(): Promise<boolean> {
  const ok = await saveFile(`fala-sauvegarde-${todayKey()}.json`, await exportJSON(), 'application/json')
  if (ok) markBackup()
  return ok
}
