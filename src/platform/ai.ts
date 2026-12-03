// Petit tuteur IA : Gemini (Google), clé gratuite créée par l'utilisateur.
// La clé reste sur l'appareil ; les questions partent directement chez Google.

export interface ChatMsg {
  role: 'user' | 'model'
  text: string
}

// Modèles rapides d'abord (« lite », réflexion minimale), puis les autres en secours.
// Liste vérifiée le 3 décembre 2026 (page « deprecations » de Google) : gemini-2.0-flash est
// arrêté, gemini-2.5-flash redirige vers 3.5 Flash-Lite. Les alias « -latest » suivent
// automatiquement les nouvelles versions, utile si une version précise disparaît.
export const MODELS = ['gemini-3.5-flash-lite', 'gemini-flash-lite-latest', 'gemini-3.6-flash', 'gemini-flash-latest', 'gemini-2.5-flash-lite']

/** Réglage « réfléchir le moins possible » : le nom du paramètre dépend de la génération du modèle. */
export function fastThinking(model: string): Record<string, unknown> {
  if (/^gemini-2\./.test(model)) return { thinkingBudget: 0 }
  return { thinkingLevel: 'minimal' }
}

const SYSTEM = `Tu es Robô, un petit tuteur de portugais européen (Portugal) dans une application d'apprentissage.
L'élève est francophone, niveau A2. Réponds toujours en français, de façon courte, claire et bienveillante (5 à 8 lignes maximum sauf demande contraire).
Règles :
- Uniquement le portugais du Portugal (pt-PT) : vocabulaire, conjugaison (tu + 3e personne, « estar a + infinitif », jamais le gérondif brésilien), orthographe de l'accord de 1990 tel qu'appliqué au Portugal. Si une forme brésilienne existe, signale-la seulement comme différence.
- Donne 1 ou 2 exemples en portugais avec leur traduction française.
- Explique la grammaire simplement, avec des comparaisons au français quand c'est utile.
- Si l'élève est en plein exercice, ne donne pas directement la réponse attendue sauf s'il la demande : donne plutôt un indice.
- Utilise **gras** pour les mots portugais importants. Pas de titres.`

let lastModel: string | null = null
let lastOk: string | null = null
/** Dernier modèle qui a répondu (affiché dans Réglages après un test). */
export function lastWorkingModel(): string | null {
  return lastOk
}

/** Lit un flux SSE de Gemini et appelle onText avec le texte accumulé. */
async function readStream(res: Response, onText: (t: string) => void): Promise<string> {
  const reader = res.body?.getReader()
  if (!reader) {
    const data = await res.json()
    const t = data?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? '').join('') ?? ''
    onText(t)
    return t
  }
  const dec = new TextDecoder()
  let buf = ''
  let text = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    buf += dec.decode(value, { stream: true })
    let nl: number
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl).trim()
      buf = buf.slice(nl + 1)
      if (!line.startsWith('data:')) continue
      try {
        const d = JSON.parse(line.slice(5))
        const parts = d?.candidates?.[0]?.content?.parts ?? []
        for (const p of parts) if (p.text && !p.thought) text += p.text
        onText(text)
      } catch {
        /* ligne incomplète */
      }
    }
  }
  return text
}

/** Hors ligne : le robot a besoin d'internet. */
export function isOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false
}

export async function askTutor(key: string, context: string, history: ChatMsg[], onText: (t: string) => void = () => undefined): Promise<string> {
  if (isOffline()) throw new Error('Pas de connexion : le robot a besoin d’internet. Le reste de l’app marche hors ligne.')
  const contents = history.map((m) => ({ role: m.role, parts: [{ text: m.text }] }))
  const makeBody = (model: string, noThinking: boolean) =>
    JSON.stringify({
      systemInstruction: { parts: [{ text: `${SYSTEM}\n\nCe que l'élève a sous les yeux en ce moment :\n${context || '(page générale de l’application)'}` }] },
      contents,
      generationConfig: { temperature: 0.4, maxOutputTokens: 800, ...(noThinking ? { thinkingConfig: fastThinking(model) } : {}) },
    })
  const order = lastModel ? [lastModel, ...MODELS.filter((m) => m !== lastModel)] : MODELS
  let lastErr = ''
  let limited = false
  // Si un modèle est surchargé (503) ou à court de quota gratuit (429), on essaie le suivant.
  for (const model of [...order, order[0]]) {
    let noThinking = true
    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: makeBody(model, noThinking),
      }).catch(() => null)
      if (!res) {
        lastErr = 'pas de connexion'
        break
      }
      if (res.ok) {
        lastModel = model
        lastOk = model
        const text = await readStream(res, onText)
        return text.trim() || 'Je n’ai pas de réponse, reformule ta question.'
      }
      const err = await res.json().catch(() => ({}))
      lastErr = err?.error?.message ?? `HTTP ${res.status}`
      if (res.status === 400 && /API key/i.test(lastErr)) throw new Error('Clé invalide. Vérifie-la dans Réglages.')
      if (res.status === 403) throw new Error('Clé refusée par Google. Vérifie-la dans Réglages.')
      // « Invalid argument » : le plus souvent le réglage de réflexion, que Google change d'une
      // génération de modèles à l'autre. On réessaie sans ce réglage, puis avec le modèle suivant.
      if (res.status === 400 && noThinking) {
        noThinking = false
        continue
      }
      if (res.status === 429) limited = true
      if (res.status >= 500 || res.status === 429) await new Promise((r) => setTimeout(r, 400))
      else if (res.status !== 404 && res.status !== 400) throw new Error(`Le robot n’a pas pu répondre (${lastErr}).`)
      break
    }
  }
  if (limited) throw new Error('Limite gratuite de Google atteinte pour l’instant : réessaie dans une minute.')
  if (/invalid argument|not found|not supported/i.test(lastErr)) throw new Error(`Le robot n’a pas pu répondre : aucun modèle Gemini n’a accepté la demande (${lastErr}).`)
  throw new Error(`Les serveurs de Google sont surchargés en ce moment, réessaie dans un instant. (${lastErr})`)
}

// ---------- Ouverture du robot et contexte de la page ----------
let state: { open: boolean; context: string } = { open: false, context: '' }
const subs = new Set<() => void>()
const emit = () => subs.forEach((f) => f())
export function openTutor(context: string) {
  // « Capture » de l'écran : tout le texte visible au moment du clic, en plus de la fiche.
  let screen = ''
  try {
    const root = document.querySelector('.session, .app, body') as HTMLElement | null
    screen = (root?.innerText ?? '').replace(/\n{2,}/g, '\n').slice(0, 3000)
  } catch {
    /* rien */
  }
  state = { open: true, context: screen ? `${context}\n\nTexte affiché à l’écran :\n${screen}` : context }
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
