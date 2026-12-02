// Petit tuteur IA : Gemini (Google), clé gratuite créée par l'utilisateur.
// La clé reste sur l'appareil ; les questions partent directement chez Google.

export interface ChatMsg {
  role: 'user' | 'model'
  text: string
}

const MODELS = ['gemini-flash-latest', 'gemini-2.5-flash', 'gemini-flash-lite-latest', 'gemini-2.0-flash']

const SYSTEM = `Tu es Robô, un petit tuteur de portugais européen (Portugal) dans une application d'apprentissage.
L'élève est francophone, niveau A2. Réponds toujours en français, de façon courte, claire et bienveillante (5 à 8 lignes maximum sauf demande contraire).
Règles :
- Uniquement le portugais du Portugal (pt-PT) : vocabulaire, conjugaison (tu + 3e personne, « estar a + infinitif », jamais le gérondif brésilien), orthographe de l'accord de 1990 tel qu'appliqué au Portugal. Si une forme brésilienne existe, signale-la seulement comme différence.
- Donne 1 ou 2 exemples en portugais avec leur traduction française.
- Explique la grammaire simplement, avec des comparaisons au français quand c'est utile.
- Si l'élève est en plein exercice, ne donne pas directement la réponse attendue sauf s'il la demande : donne plutôt un indice.
- Utilise **gras** pour les mots portugais importants. Pas de titres.`

let lastModel: string | null = null

export async function askTutor(key: string, context: string, history: ChatMsg[]): Promise<string> {
  const contents = history.map((m) => ({ role: m.role, parts: [{ text: m.text }] }))
  const body = JSON.stringify({
    systemInstruction: { parts: [{ text: `${SYSTEM}\n\nCe que l'élève a sous les yeux en ce moment :\n${context || '(page générale de l’application)'}` }] },
    contents,
    generationConfig: { temperature: 0.4, maxOutputTokens: 800 },
  })
  const order = lastModel ? [lastModel, ...MODELS.filter((m) => m !== lastModel)] : MODELS
  let lastErr = ''
  for (const model of order) {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body,
    })
    if (res.ok) {
      lastModel = model
      const data = await res.json()
      const text = data?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? '').join('') ?? ''
      return text.trim() || 'Je n’ai pas de réponse, reformule ta question.'
    }
    const err = await res.json().catch(() => ({}))
    lastErr = err?.error?.message ?? `HTTP ${res.status}`
    if (res.status === 400 && /API key/i.test(lastErr)) throw new Error('Clé invalide. Vérifie-la dans Réglages.')
    if (res.status === 403) throw new Error('Clé refusée par Google. Vérifie-la dans Réglages.')
    if (res.status === 429) throw new Error('Trop de questions d’affilée : attends une minute (limite gratuite de Google).')
    if (res.status !== 404) break
  }
  throw new Error(`Le robot n’a pas pu répondre (${lastErr}).`)
}

// ---------- Ouverture du robot et contexte de la page ----------
let state: { open: boolean; context: string } = { open: false, context: '' }
const subs = new Set<() => void>()
const emit = () => subs.forEach((f) => f())
export function openTutor(context: string) {
  state = { open: true, context }
  emit()
}
export function closeTutor() {
  state = { ...state, open: false }
  emit()
}
export function getTutorState() {
  return state
}
export function subscribeTutor(f: () => void) {
  subs.add(f)
  return () => {
    subs.delete(f)
  }
}

// ---------- Clé (gardée hors des sauvegardes exportées) ----------
const KEY = 'fala.geminiKey'
export function getAiKey(): string {
  try {
    return localStorage.getItem(KEY) ?? ''
  } catch {
    return ''
  }
}
export function setAiKey(k: string) {
  try {
    if (k) localStorage.setItem(KEY, k.trim())
    else localStorage.removeItem(KEY)
  } catch {
    /* rien */
  }
}
