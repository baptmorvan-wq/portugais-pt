import { isNativeApp } from './native'

// Collecte anonyme des questions posées à Sardi (avec l'accord de l'utilisateur).
// But : savoir ce que les utilisateurs demandent pour repérer quoi ajouter à Fala.
//
// Serveur : une table Supabase (offre gratuite). L'app ne peut qu'AJOUTER des lignes :
// personne ne peut lire les questions depuis l'app, seul le propriétaire du projet les voit.
// Sans réseau, les questions attendent sur le téléphone et partent au retour du réseau.
// Tant que COLLECTE_URL / COLLECTE_KEY sont vides, rien n'est envoyé ni affiché.

/** Adresse du projet Supabase (ex. https://abcd.supabase.co). Publique, sans danger. */
export const COLLECTE_URL = 'https://ihczigdbelczzwlkjook.supabase.co'
/** Clé publique du projet (« publishable » sb_publishable_… ou ancienne clé « anon »). Publique, sans danger. */
export const COLLECTE_KEY = 'sb_publishable_q20oXgL2el9yogUCFBt80A_ZzDPHQol'

const TABLE = 'questions_sardi'
const CONSENT = 'fala.partageQuestions'
const PENDING = 'fala.questionsAEnvoyer'
const DEVICE = 'fala.appareilAnonyme'
const MAX_PENDING = 200

export type Consent = 'oui' | 'non' | null
export type Origine = 'ecrit' | 'suggestion' | 'vocal'

export interface CollectedQuestion {
  question: string
  contexte: string
  origine: Origine
  appareil: string
  plateforme: string
  pose_le: string
}

let config = { url: COLLECTE_URL, key: COLLECTE_KEY }
/** Pour les tests : remplace l'adresse et la clé. */
export function setCollecteConfig(url: string, key: string) {
  config = { url, key }
  emit()
}
export function collecteActive(): boolean {
  if (typeof window !== 'undefined') {
    const t = (window as unknown as { __falaCollecte?: { url: string; key: string } }).__falaCollecte
    if (t) config = t
  }
  return !!(config.url && config.key)
}

const subs = new Set<() => void>()
const emit = () => subs.forEach((f) => f())
export function subscribeConsent(f: () => void) {
  subs.add(f)
  return () => {
    subs.delete(f)
  }
}

export function getConsent(): Consent {
  try {
    const v = localStorage.getItem(CONSENT)
    return v === 'oui' || v === 'non' ? v : null
  } catch {
    return null
  }
}
export function setConsent(v: 'oui' | 'non') {
  try {
    localStorage.setItem(CONSENT, v)
    // Refus : ce qui attendait d'être envoyé est effacé.
    if (v === 'non') localStorage.removeItem(PENDING)
  } catch {
    /* rien */
  }
  emit()
  if (v === 'oui') void flushQuestions()
}

/** Identifiant tiré au hasard, sans lien avec la personne : sert seulement à compter les utilisateurs. */
function deviceId(): string {
  try {
    let id = localStorage.getItem(DEVICE)
    if (!id) {
      id = (crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`).slice(0, 36)
      localStorage.setItem(DEVICE, id)
    }
    return id
  } catch {
    return 'inconnu'
  }
}

function readPending(): CollectedQuestion[] {
  try {
    const raw = localStorage.getItem(PENDING)
    const list = raw ? (JSON.parse(raw) as CollectedQuestion[]) : []
    return Array.isArray(list) ? list : []
  } catch {
    return []
  }
}
function writePending(list: CollectedQuestion[]) {
  try {
    if (list.length) localStorage.setItem(PENDING, JSON.stringify(list.slice(-MAX_PENDING)))
    else localStorage.removeItem(PENDING)
  } catch {
    /* rien */
  }
}

/** Ce que l'élève regardait, en court (le titre de la fiche, pas tout l'écran). */
export function shortContext(context: string): string {
  const head = context.split('\n\nTexte affiché à l’écran :')[0]
  return head.replace(/\s+/g, ' ').trim().slice(0, 300)
}

/** Note une question posée à Sardi. Rien ne part sans l'accord de l'utilisateur. */
export function collectQuestion(question: string, context: string, origine: Origine) {
  const q = question.trim()
  if (!q || !collecteActive() || getConsent() !== 'oui') return
  writePending([
    ...readPending(),
    {
      question: q.slice(0, 2000),
      contexte: shortContext(context),
      origine,
      appareil: deviceId(),
      plateforme: isNativeApp() ? 'iphone' : 'web',
      pose_le: new Date().toISOString(),
    },
  ])
  void flushQuestions()
}

let flushing: Promise<void> | null = null
/** Envoie les questions en attente (au démarrage, au retour du réseau, après chaque question). */
export function flushQuestions(): Promise<void> {
  if (flushing) return flushing
  flushing = (async () => {
    const list = readPending()
    if (!list.length || !collecteActive() || getConsent() !== 'oui') return
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return
    const headers: Record<string, string> = { 'Content-Type': 'application/json', apikey: config.key, Prefer: 'return=minimal' }
    // Ancienne clé « anon » (un JWT) : Supabase la veut aussi dans Authorization. Nouvelle clé : apikey suffit.
    if (config.key.startsWith('eyJ')) headers.Authorization = `Bearer ${config.key}`
    try {
      const res = await fetch(`${config.url.replace(/\/+$/, '')}/rest/v1/${TABLE}`, { method: 'POST', headers, body: JSON.stringify(list) })
      // Envoyé : on retire exactement ce qui est parti (d'autres questions ont pu arriver entre-temps).
      if (res.ok) writePending(readPending().slice(list.length))
      // Refus définitif du serveur (ligne invalide) : on jette pour ne pas bloquer la file.
      else if (res.status === 400 || res.status === 413) writePending(readPending().slice(list.length))
    } catch {
      /* Pas de réseau : on réessaiera. */
    }
  })().finally(() => {
    flushing = null
  })
  return flushing
}

/** Au démarrage : envoie ce qui attend, puis à chaque retour du réseau. */
export function startCollecte() {
  if (typeof window === 'undefined') return
  void flushQuestions()
  window.addEventListener('online', () => void flushQuestions())
}

/** Nombre de questions en attente d'envoi (pour les tests et les Réglages). */
export function pendingCount(): number {
  return readPending().length
}
