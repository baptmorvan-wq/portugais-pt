// Modèle de données du catalogue (contenu pédagogique, en lecture seule).
export type Level = 'A1' | 'A2' | 'B1' | 'B2'
export type Kind = 'verbe' | 'expression' | 'nom' | 'adjectif' | 'mot' | 'forme'

export interface Item {
  /** Identifiant stable : ne jamais le changer une fois publié. */
  id: string
  fr: string
  pt: string
  kind: Kind
  /** Priorité (1 = à apprendre en premier). Critère principal d'ordre. */
  rank: number
  level: Level
  themes: string[]
  ex: { pt: string; fr: string }
  /** Partie de ex.pt à masquer dans l'exercice « compléter la phrase ». */
  cloze?: string
  /** Autres réponses portugaises acceptées (synonymes, variantes). */
  alt?: string[]
  /** Mots proches du sens mais pas attendus : comptés justes (« presque ») avec un rappel. */
  near?: string[]
  note?: string
  /** Autre sens courant (vrais pièges seulement, ex. pronto = aussi « prêt »). */
  also?: { fr: string; pt?: string }
  /** Pour les formes conjuguées. */
  verb?: string
  tense?: string
  /** Mauvaises réponses plausibles imposées (ex. sou/estou). */
  distractors?: string[]
  /** Mots à apprendre avant celui-ci. */
  requires?: string[]
  /** Ajouté par l'utilisateur (import CSV). */
  custom?: boolean
}

export interface DialogueTurn {
  /** Réplique de l'interlocuteur. */
  npc: { pt: string; fr: string }
  /** Réponses proposées ; la première listée n'est pas forcément la bonne. */
  options: { pt: string; fr: string; ok: boolean; why?: string }[]
}

export interface Dialogue {
  id: string
  title: string
  situation: string
  level: Level
  order: number
  turns: DialogueTurn[]
}

export type ExerciseType =
  | 'pt2fr' // voir le mot portugais, choisir le sens
  | 'fr2pt' // voir le français, choisir le mot portugais
  | 'say' // voir le français, le dire de mémoire, puis vérifier soi-même
  | 'listen' // écouter, choisir le mot
  | 'cloze' // compléter la phrase
  | 'order' // remettre les mots dans l'ordre
  | 'conj' // choisir la bonne forme conjuguée
  | 'speak' // prononcer
  | 'type' // écrire (rare)
  | 'image' // voir une image, dire le mot de mémoire, puis vérifier soi-même
  | 'trap' // faux ami : choisir le sens, dire si on est sûr, puis la correction
  | 'phrase' // traduire une phrase française en portugais (écrite ou dictée), corrigée par Sardi
