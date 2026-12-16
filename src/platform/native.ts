// Fala installée comme vraie app iPhone (Capacitor) plutôt que comme page web.
// L'app native embarque tout (pages, données, voix) : pas de service worker ni de téléchargement hors ligne.

export function isNativeApp(): boolean {
  const cap = (globalThis as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor
  return !!cap?.isNativePlatform?.()
}

/** Partage un fichier depuis l'app native (feuille de partage iOS : Fichiers, iCloud Drive, AirDrop…). */
export async function shareFileNative(name: string, content: string): Promise<boolean> {
  const [{ Filesystem, Directory, Encoding }, { Share }] = await Promise.all([import('@capacitor/filesystem'), import('@capacitor/share')])
  const { uri } = await Filesystem.writeFile({ path: name, data: content, directory: Directory.Cache, encoding: Encoding.UTF8 })
  try {
    await Share.share({ title: name, files: [uri] })
    return true
  } catch {
    // Feuille de partage fermée sans choisir.
    return false
  }
}

/** Partage une image depuis l'app native (« Enregistrer l'image » l'envoie dans Photos). */
export async function shareImageNative(name: string, blob: Blob): Promise<boolean> {
  const [{ Filesystem, Directory }, { Share }] = await Promise.all([import('@capacitor/filesystem'), import('@capacitor/share')])
  const data = await new Promise<string>((res, rej) => {
    const r = new FileReader()
    r.onload = () => res(String(r.result).split(',')[1] ?? '')
    r.onerror = () => rej(r.error)
    r.readAsDataURL(blob)
  })
  const { uri } = await Filesystem.writeFile({ path: name, data, directory: Directory.Cache })
  try {
    await Share.share({ title: name, files: [uri] })
    return true
  } catch {
    return false
  }
}
