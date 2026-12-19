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
  /** Didacticiels déjà couverts par celui-ci (marqués vus avec lui : pas de doublon à la 1re ouverture). */
  covers?: string[]
  steps: TutoStep[]
}

export const TUTORIALS: Tutorial[] = [
  {
    id: 'accueil',
    title: 'Découvrir Fala',
    trigger: '.hero .cta',
    tab: 'home',
    covers: ['niveau'],
    steps: [
      { text: 'Olá ! Moi, c’est Sardi. Je te fais visiter Fala : tu touches, je t’explique.' },
      { target: '.hero', text: 'Ton tableau du jour : tes mots appris et ton objectif. L’anneau se remplit à chaque leçon.' },
      { target: '.home-top .streak', text: 'Ta série de jours. Une leçon par jour garde la flamme allumée.' },
      { target: '.lvl-home', text: 'Ici, ton niveau de portugais, de A1 à B1+. Touche-le pour le détail et le test éclair.' },
      { target: '.sardi-fab', tap: true, text: 'Et moi, je suis toujours là. Touche-moi pour me poser une question.' },
      { target: '.tutor-sheet', text: 'Ici, tu me demandes ce que tu veux, à l’écrit ou à voix haute : un mot, une règle, un exemple.' },
      { target: '.tutor-sheet > .row > button[aria-label="Fermer"]', tap: true, text: 'Touche la croix pour revenir.' },
      { target: '.tabbar nav', text: 'En bas, les autres sections : mots, conjugaison, conversations, réglages. Je te les montrerai la première fois.' },
      { target: '.hero .cta', text: 'Mots, verbes, écoute : tout se travaille dans tes leçons. Ici, tu vois l’objectif de la prochaine. Les autres sections, c’est pour aller plus loin.' },
      { target: '.goal-change', wait: 800, text: 'Envie d’autre chose ? Touche « Changer d’objectif » : un verbe, des mots, une révision ou une écoute.' },
      { target: '.hero .cta', tap: true, text: 'À toi ! Lance ta leçon du jour.' },
    ],
  },
  {
    id: 'niveau',
    title: 'Mon niveau',
    trigger: '.lvl-home:not(.placeholder)',
    tab: 'home',
    steps: [
      { target: '.lvl-home', text: 'Voici ton niveau de portugais, de A1 à B1+. Le petit tram avance avec tes progrès.' },
      { target: '.lvl-home', tap: true, text: 'Touche-le pour voir le détail.' },
      { target: '.lvl-hero', wait: 1500, text: 'Ton niveau estimé, et combien de mots tu comprends dans une conversation.' },
      { target: '.lvl-gauge', text: 'Il vient des mots que tu as retenus et des temps que tu sais conjuguer.' },
      { target: '.lvl-test-cta', text: 'Le test éclair compte aussi les mots appris ailleurs. Quatre minutes, à refaire toutes les six semaines.' },
      { target: '.lvl-sheet > .row > button[aria-label="Fermer"]', tap: true, text: 'Touche la croix pour revenir.' },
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
      { text: 'Bienvenue dans la conjugaison ! Tes leçons travaillent déjà les verbes. Ici, tu vas plus loin, à ton rythme.' },
      { target: '[data-tuto="conj-mode"]', text: 'Choisis comment répondre : à voix haute ou à l’écrit.' },
      { target: '.conj-map', text: 'Ta carte : chaque case se colore quand une forme est acquise, puis solide.' },
      { target: '.verbs-go', wait: 300, text: 'Ici, tu t’entraînes sur les verbes que tu connais.' },
      { target: '.flash-go', text: 'L’écoute éclair : une minute pour reconnaître les temps à l’oreille.' },
      { target: '.unit-next .btn', wait: 300, tap: true, text: 'À toi ! Touche « Découvrir » pour ouvrir ton prochain temps sans attendre ta leçon.' },
    ],
  },
  {
    id: 'objectif',
    title: 'L’objectif de la leçon',
    trigger: '.goal-intro',
    where: 'au début de ta prochaine leçon',
    steps: [
      { target: '.goal-bubble', text: 'Chaque leçon a un objectif : un verbe à un temps, de nouveaux mots, une révision ou une écoute. Je te l’annonce ici.' },
      { text: 'Un verbe, on l’apprend d’abord (tableau, écoute, petits exercices), puis tu le récites le lendemain. Ensuite seulement, il arrive dans des phrases.' },
      { target: '.goal-go', tap: true, text: 'À toi ! On commence.' },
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
  {
    id: 'volet-ecoute',
    title: 'Le volet du jour',
    trigger: '.flash.listen .flash-prompt',
    where: 'à tes prochaines leçons',
    with: ['volet-oreille', 'volet-paire', 'volet-sprint', 'volet-eclair', 'volet-aide-mots', 'volet-aide-aucune'],
    steps: [
      { text: 'Ta leçon a un volet en plus, différent chaque jour : écoute d’histoire, oreille portugaise, sprint de mots ou écoute éclair.' },
      { target: '.flash.listen .flash-prompt', text: 'Écoute une phrase de ton histoire, autant de fois que tu veux, normalement ou lentement.' },
      { target: '.flash.listen .listen-choices', text: 'Puis choisis ce qu’elle veut dire.' },
      { target: '.flash.listen .flash-prompt .btn.ghost', wait: 600, text: 'Bloqué ? Affiche l’aide, pour moitié des points. Plus tu réussis, plus elle s’efface : la phrase, puis les mots-clés, puis plus rien.' },
    ],
  },
  {
    id: 'volet-aide-mots',
    title: 'L’aide qui s’efface',
    hidden: true,
    trigger: '.flash.listen[data-help="mots"] .flash-prompt',
    steps: [{ target: '.flash.listen .flash-prompt', text: 'Bravo, ton oreille progresse ! Maintenant l’aide ne montre plus que les mots-clés de la phrase.' }],
  },
  {
    id: 'volet-aide-aucune',
    title: 'Sans aide',
    hidden: true,
    trigger: '.flash.listen[data-help="aucune"] .flash-prompt',
    steps: [{ target: '.flash.listen .flash-prompt', text: 'Tu n’as plus besoin d’aide : tu écoutes comme au Portugal, sans le texte. Tu peux toujours réécouter lentement.' }],
  },
  {
    id: 'volet-oreille',
    title: 'L’oreille portugaise',
    hidden: true,
    trigger: '.flash.ear .flash-prompt',
    steps: [
      { text: 'Oreille portugaise ! Au Portugal, on avale des voyelles : « semana » se dit presque « s’mana ». On entraîne ton oreille à les reconnaître.' },
      { target: '.flash.ear .flash-prompt', text: 'Écoute la phrase, lentement si tu veux.' },
      { target: '.flash.ear .ear-choices', text: 'Touche le mot que tu as entendu. Ensuite, je te montre la règle.' },
    ],
  },
  {
    id: 'volet-paire',
    title: 'Les paires d’accent',
    hidden: true,
    trigger: '.flash.ear[data-pair] .flash-prompt',
    steps: [{ target: '.flash.ear .ear-choices', text: 'Deux mots presque pareils : seul l’accent change, comme « fábrica » et « fabrica ». Écoute bien quelle syllabe est appuyée.' }],
  },
  {
    id: 'volet-sprint',
    title: 'Le sprint de mots',
    hidden: true,
    trigger: '.flash.sprint .sprint-ready',
    steps: [
      { target: '.flash.sprint .sprint-ready', text: 'Le sprint : 30 secondes pour reconnaître des mots que tu connais bien. Ça ne compte pas dans ta réussite, et chaque bon mot rapporte 2 pastéis.' },
      { target: '.flash.sprint .btn.block', tap: true, text: 'Touche « C’est parti » quand tu es prêt.' },
    ],
  },
  {
    id: 'volet-eclair',
    title: 'L’écoute éclair',
    hidden: true,
    trigger: '.session .flash:not(.listen):not(.ear):not(.sprint) .flash-choices',
    steps: [{ target: '.flash .flash-choices', text: 'L’écoute éclair : écoute la phrase et trouve quand ça se passe, juste à l’oreille, grâce à la terminaison du verbe.' }],
  },
  {
    id: 'ecouter-dabord',
    title: 'Écouter d’abord',
    trigger: '.story-cycle .story-controls',
    where: 'à ta prochaine histoire nouvelle',
    steps: [
      { text: 'Une histoire nouvelle s’écoute d’abord, sans le texte. Rien n’est noté : c’est pour entraîner ton oreille.' },
      { target: '.story-cycle .story-controls', text: 'Écoute-la, lentement avec l’escargot si tu veux.' },
      { target: '.story-cycle .cycle-foot .btn.block', text: 'Ensuite : de quoi parle l’histoire, les mots que tu as entendus, une phrase à écrire. Et enfin le texte.' },
    ],
  },
  {
    id: 'histoire-sardi',
    title: 'Les histoires de Sardi',
    trigger: '.story-write .btn',
    where: 'quand tu auras lu toutes les histoires',
    steps: [{ target: '.story-write .btn', text: 'Tu as lu toutes mes histoires ! Touche ici et j’en écris une nouvelle avec tes mots, vérifiée en portugais du Portugal.' }],
  },
  {
    id: 'ecoute-dehors',
    title: 'Écoute dehors',
    trigger: '.session.outside .outside-pod',
    where: 'à ta prochaine visite d’« Écouter des podcasts »',
    with: ['ecoute-dehors-lien'],
    steps: [
      { target: '.session.outside .outside-pod', text: 'Des podcasts gratuits en portugais du Portugal, avec leur niveau. Touche-en un pour l’ouvrir.' },
      { target: '.session.outside .outside-text', text: 'Colle ici la transcription d’un épisode.' },
      { target: '.session.outside .stage > .btn.block', text: 'Je te dis quelle part des mots tu connais : dès 95 %, l’épisode est à ta portée. Et je te propose d’apprendre ses mots.' },
    ],
  },
  {
    id: 'ecoute-dehors-lien',
    title: 'Écouter des podcasts',
    hidden: true,
    trigger: '.outside-link',
    steps: [{ target: '.outside-link', text: 'Envie d’écouter du vrai portugais, hors de Fala ? Ici, je t’aide à choisir des podcasts à ta mesure.' }],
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
  for (const c of TUTORIALS.find((t) => t.id === id)?.covers ?? []) s.add(c)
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

