/** Quand utiliser chaque temps : une phrase courte et un exemple pt-PT traduit. */
export interface TenseInfo {
  when: string
  pt: string
  fr: string
}

const INFO: Record<string, TenseInfo> = {
  'présent': {
    when: 'Ce qu’on fait en ce moment, d’habitude ou toujours.',
    pt: 'Moro em Lisboa e trabalho num café.',
    fr: 'J’habite à Lisbonne et je travaille dans un café.',
  },
  'passé': {
    when: 'Une action terminée, à un moment précis du passé (« j’ai mangé »).',
    pt: 'Ontem comi bacalhau ao almoço.',
    fr: 'Hier, j’ai mangé de la morue au déjeuner.',
  },
  'imparfait': {
    when: 'Une habitude ou une situation en cours dans le passé (le décor, pas l’événement).',
    pt: 'Quando era criança, comia pizza.',
    fr: 'Quand j’étais enfant, je mangeais de la pizza.',
  },
  'futur': {
    when: 'Le futur à l’écrit ou dans un registre soutenu. À l’oral, on dit plutôt ir + infinitif.',
    pt: 'Amanhã choverá em todo o país.',
    fr: 'Demain, il pleuvra dans tout le pays.',
  },
  'conditionnel': {
    when: 'Ce qui arriverait si une condition était remplie. À l’oral, on le remplace souvent par l’imparfait.',
    pt: 'Se tivesse tempo, viajaria mais.',
    fr: 'Si j’avais le temps, je voyagerais plus.',
  },
  'futur proche': {
    when: 'La façon normale de parler du futur à l’oral, comme « je vais faire ».',
    pt: 'Logo à noite vou jantar com a Ana.',
    fr: 'Ce soir, je vais dîner avec Ana.',
  },
  'en cours': {
    when: 'Ce qui est en train de se passer, là, maintenant. Au Portugal : estar a + infinitif.',
    pt: 'Agora estou a trabalhar, ligo-te depois.',
    fr: 'Là, je travaille, je te rappelle après.',
  },
  'impératif': {
    when: 'Pour donner un ordre, un conseil ou inviter quelqu’un.',
    pt: 'Fecha a porta, por favor.',
    fr: 'Ferme la porte, s’il te plaît.',
  },
  'passé composé portugais': {
    when: 'Une action répétée depuis un moment jusqu’à aujourd’hui. Pour une action unique, on prend le passé.',
    pt: 'Tenho dormido mal esta semana.',
    fr: 'Je dors mal cette semaine.',
  },
  'subjonctif présent': {
    when: 'Après un souhait, un conseil ou un doute : « espero que… », « talvez… », « é melhor que… ».',
    pt: 'Espero que faças boa viagem.',
    fr: 'J’espère que tu feras bon voyage.',
  },
  'subjonctif imparfait': {
    when: 'Avec « se » pour une hypothèse (si j’avais…), ou après un souhait au passé.',
    pt: 'Se tivesse tempo, ia contigo.',
    fr: 'Si j’avais le temps, j’irais avec toi.',
  },
  'subjonctif futur': {
    when: 'Après « quando », « se », « logo que » pour un futur : très courant au Portugal, sans équivalent en français.',
    pt: 'Quando puderes, liga-me.',
    fr: 'Quand tu pourras, appelle-moi.',
  },
  'imparfait de politesse': {
    when: 'Pour demander poliment, comme « je voudrais ». Très courant au Portugal, à la place du conditionnel.',
    pt: 'Queria um café, se faz favor.',
    fr: 'Je voudrais un café, s’il vous plaît.',
  },
}

/** Accepte les libellés des tableaux (« Passé (pretérito perfeito) ») et des exercices (« futur proche (ir + infinitif) »). */
export function tenseInfo(name: string | undefined): TenseInfo | undefined {
  if (!name) return undefined
  let k = name.split(' (')[0].trim().toLowerCase()
  if (k === 'passé simple') k = 'passé'
  return INFO[k]
}

export const TENSE_KEYS = Object.keys(INFO)
