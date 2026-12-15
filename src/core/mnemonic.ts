// Astuce mnémotechnique de Sardi pour un mot difficile : une phrase courte, en français,
// qui relie le son du mot portugais à son sens (méthode du mot-clé, Atkinson 1975),
// ou à un mot français de même famille quand il existe.
import type { Item } from './types'

/** Au-delà, ce n'est plus une astuce mais une explication : on coupe. */
export const MNEMO_MAX = 180

export const MNEMO_PROMPT = `Tu es Sardi, tutrice de portugais du Portugal (pt-PT) pour un francophone.
On te donne un mot que l'élève n'arrive pas à retenir. Invente UNE astuce mnémotechnique pour le retenir.
Règles :
- Une seule phrase en français, 20 mots maximum. Pas d'introduction, pas de guillemets autour de la phrase.
- Mets le mot portugais en **gras**.
- Méthode préférée : un mot ou une expression française qui SONNE comme le mot portugais (prononciation du Portugal : e final muet, voyelles non accentuées avalées, s final = « ch »), relié au sens par une petite image concrète, drôle ou visuelle.
- Si un mot français de la même famille existe vraiment, tu peux l'utiliser ; n'invente jamais d'étymologie ni de fausse ressemblance.
- L'astuce doit mener au mot portugais exact, pas à un mot voisin.`

export function mnemoRequest(item: Item, avoid: string[] = []): string {
  return [
    `Mot portugais : ${item.pt}`,
    `Sens en français : ${item.fr}`,
    item.verb && item.verb !== item.pt ? `(forme du verbe ${item.verb})` : '',
    `Exemple : ${item.ex.pt} = ${item.ex.fr}`,
    avoid.length ? `Astuces déjà proposées, à ne pas répéter (trouve une autre idée) :\n${avoid.map((a) => `- ${a}`).join('\n')}` : '',
  ]
    .filter(Boolean)
    .join('\n')
}

/** Nettoie la réponse du modèle : une seule phrase courte, sans guillemets ni préambule. */
export function cleanMnemo(raw: string): string {
  let t = raw.replace(/\r/g, '').trim()
  // Première ligne non vide seulement.
  t = t.split('\n').map((l) => l.trim()).find(Boolean) ?? ''
  t = t.replace(/^(astuce|mnémo(technique)?|idée)\s*:\s*/i, '')
  t = t.replace(/^[«"“]\s*/, '').replace(/\s*[»"”]$/, '').trim()
  if (t.length > MNEMO_MAX) {
    const cut = t.slice(0, MNEMO_MAX)
    const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf(' ! '), cut.lastIndexOf(' ; '))
    t = end > 40 ? cut.slice(0, end + 1).trim() : cut.replace(/\s+\S*$/, '') + '…'
  }
  return t
}
