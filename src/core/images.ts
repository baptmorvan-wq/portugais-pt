// « Nomme l'image » : un dessin à la place du français, pour aller du concept au mot
// portugais sans passer par la traduction. Seulement pour des mots qu'une image dit sans ambiguïté.
// Les dessins sont dans src/ui/drawn-data.ts (générés par scripts/gen_drawn.mjs).
import { PICTURES } from '../ui/drawn-data'

/** Renvoie l'id du dessin du mot s'il en a un. */
export function imageOf(id: string): string | undefined {
  return PICTURES[id] ? id : undefined
}

/**
 * « Piège pour francophone » : le sens qu'un francophone devine à tort pour un faux ami.
 * Il sert de mauvaise réponse principale, et l'erreur commise avec assurance est corrigée en grand.
 */
export const TRAPS: Record<string, string> = {
  'fa.puxar': 'Pousser',
  'fa.esquisito': 'Exquis',
  'fa.apelido': 'Le surnom',
  'fa.atender': 'Attendre',
  'fa.balcao': 'Le balcon',
  'fa.talho': 'La taille',
  'fa.presunto': 'Présumé',
  'fa.salsa': 'La sauce',
  'fa.garrafa': 'La carafe',
  'fa.vaga': 'La vague',
  'fa.carta': 'La carte',
  'fa.pasta': 'Les pâtes',
  'fa.ordenado': 'Ordonné, rangé',
  'fa.reparar': 'Réparer',
  'fa.fato': 'Le fait',
  'fa.propina': 'Le pourboire',
  'n.constipacao': 'La constipation',
}

export function trapOf(id: string): string | undefined {
  return TRAPS[id]
}
