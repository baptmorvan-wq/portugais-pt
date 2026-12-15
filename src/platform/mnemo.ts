// Astuces mnémotechniques de Sardi : demande à l'IA puis garde sur l'appareil.
import type { Item } from '../core/types'
import { askMnemonic, getAiKey } from './ai'
import { getMnemo, saveMnemo } from '../data/repo'

// Une seule demande à la fois par mot, même si deux écrans la lancent.
const inflight = new Map<string, Promise<string | null>>()

/** Trouve (ou retrouve) l'astuce du mot ; `again` : en demande une nouvelle. null si impossible. */
export function fetchMnemo(item: Item, again = false): Promise<string | null> {
  const k = `${item.id}${again ? ':again' : ''}`
  const running = inflight.get(k)
  if (running) return running
  const p = (async () => {
    const prev = await getMnemo(item.id)
    if (prev && !again) return prev.text
    if (!getAiKey()) return null
    try {
      const text = await askMnemonic(item, prev?.seen ?? [])
      await saveMnemo(item.id, text)
      return text
    } catch {
      return null
    }
  })().finally(() => inflight.delete(k))
  inflight.set(k, p)
  return p
}

/** Prépare en arrière-plan les astuces manquantes (ex. mots qui viennent de devenir difficiles). */
export async function prefetchMnemos(items: Item[], max = 8): Promise<void> {
  if (!getAiKey()) return
  for (const it of items.slice(0, max)) {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return
    if (await getMnemo(it.id)) continue
    await fetchMnemo(it)
  }
}

