// Notifications locales de l'app iPhone (plugin natif FalaNotif, ios/App/App/FalaNotifPlugin.swift).
// Aucune n'existe dans la version web : Safari ne permet pas de les programmer à l'avance sans serveur.
import { registerPlugin } from '@capacitor/core'
import type { Catalog } from '../data/catalog'
import { getCards, getMnemo, getSettings, getStats, type Stats } from '../data/repo'
import { DEFAULT_NOTIF, planNotifications, type NotifPrefs, type NotifWord, type PlannedNotif } from '../core/notifications'
import { widgetWordIds } from './widget'
import { isNativeApp } from './native'

export type NotifPermission = 'granted' | 'denied' | 'prompt'

interface NativeNotif {
  id: number
  at: number
  title: string
  body: string
  url?: string
  image?: string
  /** Afficher même quand Fala est ouverte (exemple des Réglages). */
  foreground?: boolean
}

interface FalaNotifPlugin {
  status(): Promise<{ state: NotifPermission }>
  request(): Promise<{ granted: boolean }>
  /** `replace` : retire d'abord toutes les notifications de Fala déjà programmées. */
  schedule(o: { items: NativeNotif[]; replace: boolean }): Promise<{ count: number }>
  cancelAll(): Promise<void>
}

const FalaNotif = registerPlugin<FalaNotifPlugin>('FalaNotif')

/** Mots montrés en notification : les difficiles d'abord, complétés par les derniers appris. */
const NOTIF_WORDS = 12

export function notifSupported(): boolean {
  return isNativeApp()
}

export function notifPrefs(p?: NotifPrefs): NotifPrefs {
  return { ...DEFAULT_NOTIF, ...(p ?? {}) }
}

export async function notifPermission(): Promise<NotifPermission> {
  if (!isNativeApp()) return 'denied'
  try {
    return (await FalaNotif.status()).state
  } catch {
    return 'denied'
  }
}

/** Demande l'autorisation (iOS ne pose la question qu'une fois ; ensuite, c'est dans Réglages de l'iPhone). */
export async function requestNotifPermission(): Promise<boolean> {
  if (!isNativeApp()) return false
  try {
    return (await FalaNotif.request()).granted
  } catch {
    return false
  }
}

function toNative(n: PlannedNotif): NativeNotif {
  return { id: n.id, at: n.at.getTime(), title: n.title, body: n.body, ...(n.url ? { url: n.url } : {}), ...(n.image ? { image: n.image } : {}) }
}

async function notifWords(catalog: Catalog, hard: string[]): Promise<NotifWord[]> {
  const ids = widgetWordIds(hard, await getCards(), catalog, NOTIF_WORDS)
  return Promise.all(
    ids.map(async (id) => {
      const it = catalog.byId.get(id)!
      const tip = (await getMnemo(id))?.text
      return tip ? { id, pt: it.pt, fr: it.fr, tip } : { id, pt: it.pt, fr: it.fr }
    }),
  )
}

/**
 * Reprogramme toutes les notifications (à chaque affichage de l'accueil). La première fois,
 * demande l'autorisation à iOS.
 */
export async function syncNotifications(catalog: Catalog, stats: Stats, now = new Date()): Promise<PlannedNotif[]> {
  if (!isNativeApp()) return []
  try {
    const prefs = notifPrefs((await getSettings()).notif)
    let state = await notifPermission()
    if (state === 'prompt') state = (await requestNotifPermission()) ? 'granted' : 'denied'
    if (state !== 'granted') return []
    const plan = planNotifications({
      now,
      lessonDone: stats.lessonsToday > 0,
      streak: stats.streak,
      due: stats.due,
      words: await notifWords(catalog, stats.hard),
      prefs,
    })
    await FalaNotif.schedule({ items: plan.map(toNative), replace: true })
    return plan
  } catch {
    // Ancienne version de l'app, sans le plugin : rien à faire.
    return []
  }
}

/** Envoie tout de suite (dans 5 s) un exemple, pour voir à quoi ressemblent les notifications. */
export async function sendSampleNotifications(catalog: Catalog, stats: Stats): Promise<boolean> {
  if (!isNativeApp()) return false
  if ((await notifPermission()) !== 'granted' && !(await requestNotifPermission())) return false
  const words = await notifWords(catalog, stats.hard)
  const plan = planNotifications({ now: new Date(2000, 0, 1, 0, 0), lessonDone: false, streak: Math.max(1, stats.streak), due: stats.due, words, prefs: DEFAULT_NOTIF })
  const word = plan.find((n) => n.kind === 'word')
  const last = plan.find((n) => n.kind === 'last')
  const t = Date.now()
  const items = [word, last].filter((n): n is PlannedNotif => !!n).map((n, i) => ({ ...toNative(n), id: 90 + i, at: t + 5000 + i * 4000, foreground: true }))
  try {
    await FalaNotif.schedule({ items, replace: false })
    return true
  } catch {
    return false
  }
}

/** Reprogramme après un changement de réglage. */
export async function resyncNotifications(catalog: Catalog): Promise<void> {
  if (!isNativeApp()) return
  await syncNotifications(catalog, await getStats(catalog))
}

/** Exemple immédiat, depuis les Réglages. */
export async function sendSample(catalog: Catalog): Promise<boolean> {
  return sendSampleNotifications(catalog, await getStats(catalog))
}
