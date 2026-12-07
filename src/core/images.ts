// « Nomme l'image » : une image (emoji) à la place du français, pour aller du concept au mot
// portugais sans passer par la traduction. Seulement pour des mots qu'une image dit sans ambiguïté.
export const IMAGES: Record<string, string> = {
  'n.telemovel': '📱',
  'n.autocarro': '🚌',
  'n.comboio': '🚆',
  'n.bilhete': '🎫',
  'n.pequenoalmoco': '🥐',
  'n.bica': '☕',
  'n.imperial': '🍺',
  'n.sumo': '🧃',
  'n.agua': '💧',
  'n.copo': '🥛',
  'n.prato': '🍽️',
  'n.pao': '🍞',
  'n.dinheiro': '💶',
  'n.ferias': '🏖️',
  'n.praia': '🏝️',
  'n.festa': '🎉',
  'n.chave': '🔑',
  'n.quarto': '🛏️',
  'n.ecra': '🖥️',
  'n.medico': '🧑‍⚕️',
  'n.constipacao': '🤧',
  'n.pastelaria': '🧁',
  'b.noite': '🌙',
  'b.manha': '🌅',
  'b.familia': '👨‍👩‍👧',
  'b.bebe': '👶',
  'b.casa': '🏠',
  'b.porta': '🚪',
  'b.janela': '🪟',
  'b.cadeira': '🪑',
  'b.cama': '🛏️',
  'b.sofa': '🛋️',
  'b.roupa': '👕',
  'b.carne': '🥩',
  'b.peixe': '🐟',
  'b.arroz': '🍚',
  'b.fruta': '🍎',
  'b.queijo': '🧀',
  'b.frango': '🍗',
  'b.batata': '🥔',
  'b.legumes': '🥦',
  'b.ovo': '🥚',
  'b.sandes': '🥪',
  'b.mao': '✋',
  'b.perna': '🦵',
  'b.braco': '💪',
  'b.dente': '🦷',
  'b.olho': '👁️',
  'b.febre': '🤒',
  'b.cidade': '🏙️',
  'b.escola': '🏫',
  'b.hospital': '🏥',
  'b.mar': '🌊',
  'b.aviao': '✈️',
  'b.bicicleta': '🚲',
  'b.carro': '🚗',
  'b.calcas': '👖',
  'b.camisa': '👔',
  'b.vestido': '👗',
  'fa.garrafa': '🍾',
  'fa.carta': '✉️',
  'fa.fato': '🤵',
  'fa.presunto': '🍖',
}

export function imageOf(id: string): string | undefined {
  return IMAGES[id]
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
