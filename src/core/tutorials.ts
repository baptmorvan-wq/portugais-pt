// Didacticiels interactifs de Sardi (demande de Baptiste, 17/12) : à la première ouverture de l'app
// et de chaque section, Sardi explique et l'élève fait lui-même l'action ; le bouton à toucher est
// mis en évidence. On peut passer un didacticiel et le revoir à tout moment depuis Réglages.

/** Une étape : ce que dit Sardi, et l'élément montré (sélecteur CSS). */
export interface TutoStep {
  text: string
  /** Élément mis en évidence. Sans cible : Sardi parle au milieu de l'écran. */
  target?: string
  /** `tap` : l'élève doit toucher l'élément pour avancer. Par défaut, bouton « Suivant ». */
  tap?: boolean
  /** Temps (ms) laissé à la cible pour apparaître ; passé ce délai, l'étape est sautée. */
  wait?: number
}

export type TutoTab = 'home' | 'words' | 'verbs' | 'talk'

export interface Tutorial {
  id: string
  /** Nom montré dans Réglages. */
  title: string
  /** Le didacticiel démarre quand cet élément est à l'écran pour la première fois. */
  trigger: string
  /** Onglet où l'emmener quand on le revoit depuis Réglages (sinon : au prochain passage). */
  tab?: TutoTab
  /** Où il revient, pour ceux qui n'ont pas d'onglet. */
  where?: string
  /** Didacticiels revus en même temps depuis Réglages (ex. les étapes d'une leçon). */
  with?: string[]
  /** Pas de ligne à lui dans Réglages (revu avec un autre). */
  hidden?: boolean
  steps: TutoStep[]
}

export const TUTORIALS: Tutorial[] = [
  {
    id: 'accueil',
    title: 'Découvrir Fala',
    trigger: '.hero .cta',
    tab: 'home',
    steps: [
      { text: 'Olá ! Moi, c’est Sardi. Je te fais visiter Fala : tu touches, je t’explique.' },
      { target: '.hero', text: 'Ton tableau du jour : tes mots appris et ton objectif. L’anneau se remplit à chaque leçon.' },
      { target: '.home-top .streak', text: 'Ta série de jours. Une leçon par jour garde la flamme allumée.' },
      { target: '.sardi-fab', tap: true, text: 'Et moi, je suis toujours là. Touche-moi pour me poser une question.' },
      { target: '.tutor-sheet', text: 'Ici, tu me demandes ce que tu veux, à l’écrit ou à voix haute : un mot, une règle, un exemple.' },
      { target: '.tutor-sheet > .row > button[aria-label="Fermer"]', tap: true, text: 'Touche la croix pour revenir.' },
      { target: '.tabbar nav', text: 'En bas, les autres sections : mots, conjugaison, conversations, réglages. Je te les montrerai la première fois.' },
      { target: '.hero .cta', tap: true, text: 'À toi ! Lance ta leçon du jour.' },
    ],
  },
  {
    id: 'lecon',
    title: 'Une leçon',
    trigger: '.session:not(.story) .tram-scene',
    where: 'à ta prochaine leçon',
    with: ['nouveau-mot', 'exercice', 'correction'],
    steps: [
      { target: '.tram-scene', text: 'Le tram avance à chaque réponse. Arrivé à la gare, la leçon est finie.' },
      { target: '.session-top .xp-chip', text: 'Chaque bonne réponse te rapporte des pastéis de nata.' },
      { target: '.session-top .icon-btn', text: 'Tu peux sortir quand tu veux : rien n’est perdu.' },
      { target: '.triage-list', wait: 800, text: 'Touche les mots que tu connais déjà : je ne te les apprendrai pas.' },
    ],
  },
  {
    id: 'nouveau-mot',
    title: 'Un nouveau mot',
    hidden: true,
    trigger: '[data-tuto="je-l-ai-dit"]',
    steps: [
      { target: '.learn-card .pt', text: 'Un nouveau mot ! Écoute-le, normalement puis lentement.' },
      { target: '.learn-card .example', text: 'Touche un mot de la phrase pour voir sa traduction.' },
      { target: '[data-tuto="je-l-ai-dit"]', tap: true, text: 'Répète-le à voix haute, puis touche « Je l’ai dit ».' },
    ],
  },
  {
    id: 'exercice',
    title: 'Les exercices',
    hidden: true,
    trigger: '.session-top .tutor-btn',
    steps: [{ target: '.session-top .tutor-btn', text: 'Bloqué ? Touche-moi : je te donne un indice, jamais la réponse.' }],
  },
  {
    id: 'correction',
    title: 'La correction',
    hidden: true,
    trigger: '.session .sheet .sheet-foot .btn',
    steps: [
      { target: '.sheet .sheet-inner', text: 'Après chaque réponse, la correction s’affiche ici. Prends le temps de la lire.' },
      { target: '.sheet .sheet-foot .btn', tap: true, text: 'Touche « Continuer » pour passer à la suite.' },
    ],
  },
  {
    id: 'mots',
    title: 'Mes mots',
    trigger: '[data-tuto="mots"]',
    tab: 'words',
    steps: [
      { target: '[data-tuto="mots"] input.search', text: 'Tout ton vocabulaire est ici. Cherche un mot en français ou en portugais.' },
      { target: '[data-tuto="mots"] .chips', text: 'Filtre tes mots : appris, à découvrir, ou difficiles.' },
      { target: '[data-tuto="mots"] .word-row', tap: true, text: 'Touche un mot pour l’ouvrir.' },
      { target: '[data-tuto="mot-ouvert"]', text: 'Tu peux l’écouter, lire son exemple et me poser une question dessus.' },
    ],
  },
  {
    id: 'conjugaison',
    title: 'La conjugaison',
    trigger: '.conj-map',
    tab: 'verbs',
    steps: [
      { text: 'Bienvenue dans la conjugaison ! On apprend les terminaisons, un temps après l’autre.' },
      { target: '[data-tuto="conj-mode"]', text: 'Choisis comment répondre : à voix haute ou à l’écrit.' },
      { target: '.conj-map', text: 'Ta carte : chaque case se colore quand une forme est acquise, puis solide.' },
      { target: '.verbs-go', wait: 300, text: 'Ici, tu t’entraînes sur les verbes que tu connais.' },
      { target: '.flash-go', text: 'L’écoute éclair : une minute pour reconnaître les temps à l’oreille.' },
      { target: '.unit-next .btn', wait: 300, tap: true, text: 'À toi ! Touche « Découvrir » pour ouvrir ton prochain temps.' },
    ],
  },
  {
    id: 'parler',
    title: 'Les conversations',
    trigger: '[data-tuto="parler"]',
    tab: 'talk',
    steps: [
      { target: '[data-tuto="parler"] .stack', text: 'Des scènes de la vie au Portugal, de plus en plus difficiles.' },
      { target: '[data-tuto="parler"] .stack > .card', tap: true, text: 'Choisis la première pour commencer.' },
      { text: 'Écoute la réplique, puis choisis ou dis ta réponse. Boa conversa !' },
    ],
  },
  {
    id: 'histoire',
    title: 'L’histoire du jour',
    trigger: '.session.story .story-text',
    where: 'à ta prochaine histoire',
    steps: [
      { target: '.story-controls .btn', text: 'Écoute l’histoire, lue par une voix portugaise.' },
      { target: '.story-text .gw', tap: true, text: 'Touche un mot pour voir sa traduction.' },
      { target: '.gloss-pop', wait: 1200, text: 'Voilà ! Les mots soulignés en orange sont ceux que tu n’as pas encore appris.' },
    ],
  },
]

const KEY = 'fala.tutos'

export function seenTutorials(): Set<string> {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return new Set(Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [])
  } catch {
    return new Set()
  }
}

function saveSeen(s: Set<string>) {
  try {
    localStorage.setItem(KEY, JSON.stringify([...s]))
  } catch {
    /* stockage plein ou interdit : le didacticiel reviendra, tant pis */
  }
}

export function markTutorialSeen(id: string) {
  const s = seenTutorials()
  s.add(id)
  saveSeen(s)
}

/** Le didacticiel rejouera au prochain passage sur son écran. */
export function resetTutorial(id: string) {
  const s = seenTutorials()
  s.delete(id)
  saveSeen(s)
}

export function resetAllTutorials() {
  saveSeen(new Set())
}

/** Didacticiels coupés pendant les tests automatiques (sauf ceux qui les testent). */
export function tutorialsEnabled(): boolean {
  try {
    if (typeof navigator !== 'undefined' && navigator.webdriver) return localStorage.getItem('fala.tutos.test') === '1'
  } catch {
    /* rien */
  }
  return true
}

