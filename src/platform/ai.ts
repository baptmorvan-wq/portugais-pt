// Petit tuteur IA : Gemini (Google), clé gratuite créée par l'utilisateur.
// La clé reste sur l'appareil ; les questions partent directement chez Google.

import { verbData } from '../core/verbs'
import { slipTenses } from '../core/verbSlips'
import { cleanMnemo, MNEMO_PROMPT, mnemoRequest } from '../core/mnemonic'
import type { Item } from '../core/types'
import { STORY_GEN_PROMPT } from '../core/storyGen'
import { acceptFix, DICTATION_FIX_PROMPT, dictationFixRequest, matchesExpected } from '../core/expectedSpeech'
import { FICHE_PROMPT, ficheRequest, parseFicheJSON, type Fiche } from '../core/fiche'
import { parsePhraseSource, parsePhraseVerdict, PHRASE_JUDGE_PROMPT, PHRASE_MAKER_PROMPT, phraseJudgeRequest, phraseMakerRequest, type PhraseSource, type PhraseVerdict } from '../core/phrase'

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

const SYSTEM = `Tu es Sardi, une petite sardine de Lisbonne, tutrice de portugais européen (Portugal) dans une application d'apprentissage.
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

/** Pas de réseau (mode avion, ou réseau « fantôme » qui ne répond pas) : la question peut attendre dans la file. */
export class NetworkError extends Error {
  constructor() {
    super('Pas de connexion : Sardi a besoin d’internet.')
    this.name = 'NetworkError'
  }
}
export function isNetworkError(e: unknown): boolean {
  return e instanceof NetworkError || (e as { name?: string })?.name === 'NetworkError'
}

type Part = { text: string } | { inlineData: { mimeType: string; data: string } }
interface GenMsg {
  role: 'user' | 'model'
  parts: Part[]
}

/**
 * Appel à Gemini avec bascule automatique d'un modèle à l'autre (surcharge, quota, réglage refusé).
 * `retryParts` : si Google refuse la requête (400), on peut proposer une variante (ex. autre type audio).
 */
async function generate(
  key: string,
  system: string,
  contents: GenMsg[],
  opts: { temperature: number; maxOutputTokens: number; responseMimeType?: string },
  onText: (t: string) => void,
  retryContents?: GenMsg[][],
): Promise<string> {
  if (isOffline()) throw new NetworkError()
  const variants = [contents, ...(retryContents ?? [])]
  let variant = 0
  const makeBody = (model: string, noThinking: boolean) =>
    JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: variants[variant],
      generationConfig: { ...opts, ...(noThinking ? { thinkingConfig: fastThinking(model) } : {}) },
    })
  const order = lastModel ? [lastModel, ...MODELS.filter((m) => m !== lastModel)] : MODELS
  let lastErr = ''
  let limited = false
  // Si un modèle est surchargé (503) ou à court de quota gratuit (429), on essaie le suivant.
  for (const model of [...order, order[0]]) {
    let noThinking = true
    for (let attempt = 0; attempt < 2 + variants.length; attempt++) {
      // Réseau « fantôme » (une barre, wifi sans internet) : on n'attend pas indéfiniment.
      const ctl = new AbortController()
      const timer = setTimeout(() => ctl.abort(), 20000)
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: makeBody(model, noThinking),
        signal: ctl.signal,
      }).catch(() => null)
      clearTimeout(timer)
      // Google injoignable : inutile d'essayer les autres modèles.
      if (!res) throw new NetworkError()
      if (res.ok) {
        lastModel = model
        lastOk = model
        return await readStream(res, onText)
      }
      const err = await res.json().catch(() => ({}))
      lastErr = err?.error?.message ?? `HTTP ${res.status}`
      if (res.status === 400 && /API key/i.test(lastErr)) throw new Error('Clé invalide. Vérifie-la dans Réglages.')
      if (res.status === 403) throw new Error('Clé refusée par Google. Vérifie-la dans Réglages.')
      // Type de fichier audio refusé : on essaie la variante suivante (autre type déclaré).
      if (res.status === 400 && /mime|audio|unsupported|format/i.test(lastErr) && variant < variants.length - 1) {
        variant++
        continue
      }
      // « Invalid argument » : le plus souvent le réglage de réflexion, que Google change d'une
      // génération de modèles à l'autre. On réessaie sans ce réglage, puis avec le modèle suivant.
      if (res.status === 400 && noThinking) {
        noThinking = false
        continue
      }
      if (res.status === 429) limited = true
      if (res.status >= 500 || res.status === 429) await new Promise((r) => setTimeout(r, 400))
      else if (res.status !== 404 && res.status !== 400) throw new Error(`Sardi n’a pas pu répondre (${lastErr}).`)
      break
    }
  }
  if (limited) throw new Error('Limite gratuite de Google atteinte pour l’instant : réessaie dans une minute.')
  if (/invalid argument|not found|not supported/i.test(lastErr)) throw new Error(`Sardi n’a pas pu répondre : aucun modèle Gemini n’a accepté la demande (${lastErr}).`)
  throw new Error(`Les serveurs de Google sont surchargés en ce moment, réessaie dans un instant. (${lastErr})`)
}

export async function askTutor(key: string, context: string, history: ChatMsg[], onText: (t: string) => void = () => undefined): Promise<string> {
  const contents: GenMsg[] = history.map((m) => ({ role: m.role, parts: [{ text: m.text }] }))
  const system = `${SYSTEM}\n\nCe que l'élève a sous les yeux en ce moment :\n${context || '(page générale de l’application)'}`
  const text = await generate(key, system, contents, { temperature: 0.4, maxOutputTokens: 800 }, onText)
  return text.trim() || 'Je n’ai pas de réponse, reformule ta question.'
}

// ---------- Dictée : Gemini écoute l'audio et le transcrit (français + portugais mélangés) ----------
export const TRANSCRIBE_PROMPT = `Tu es un transcripteur. L'audio est un élève francophone qui pose une question à son tuteur de portugais européen.
Il mélange librement le français et le portugais du Portugal (pt-PT) dans la même phrase.
Transcris exactement ce qu'il dit :
- chaque mot dans sa langue d'origine, sans rien traduire ;
- orthographe correcte : accents français, et orthographe du Portugal pour les mots portugais (ex. « facto », « autocarro », « estou a falar ») ;
- si l'élève prononce mal un mot portugais, écris le mot portugais qu'il a visiblement voulu dire ;
- s'il épelle ou cite un mot portugais, garde-le tel quel ;
- ponctuation naturelle, point d'interrogation pour les questions ;
- ne réponds PAS à la question, n'ajoute ni commentaire ni guillemets.
Si l'audio est vide ou inaudible, renvoie exactement : (rien)`

/** Type déclaré à Google selon ce que le téléphone a enregistré (iPhone : mp4/AAC, Chrome : webm/Opus). */
export function audioMimeVariants(recorded: string): string[] {
  const t = (recorded || '').split(';')[0].trim().toLowerCase()
  if (t.includes('webm')) return ['audio/webm', 'audio/ogg']
  if (t.includes('ogg')) return ['audio/ogg']
  if (t.includes('wav')) return ['audio/wav']
  if (t.includes('mpeg') || t.includes('mp3')) return ['audio/mp3']
  // iPhone (Safari) : conteneur MP4 contenant de l'AAC.
  return ['audio/mp4', 'audio/m4a', 'audio/aac']
}

/** Dictée d'une traduction en portugais : on garde les fautes, l'élève relit avant d'envoyer. */
export const PHRASE_TRANSCRIBE_PROMPT = `Tu es un transcripteur. L'audio est un élève francophone qui dit une phrase en portugais du Portugal (pt-PT), en traduction d'une phrase française.
Transcris EXACTEMENT ce qu'il dit, en orthographe du Portugal, avec accents et ponctuation.
IMPORTANT : ne corrige PAS ses fautes de grammaire, de conjugaison, de préposition ni de vocabulaire, ne complète rien : l'élève relira sa phrase et c'est justement ce qu'on vérifie. Écris seulement correctement l'orthographe des mots qu'il a vraiment dits.
S'il dit quelques mots en français, transcris-les en français.
Ne traduis rien, n'ajoute ni commentaire ni guillemets.
Si l'audio est vide ou inaudible, renvoie exactement : (rien)`

/**
 * Consigne ajoutée quand l'exercice connaît la réponse attendue : en cas de doute entre deux mots
 * qui sonnent pareil, la transcription penche vers elle, sans effacer une vraie faute.
 */
export function expectedHint(expected: string[], draft = ''): string {
  const list = expected.filter((e) => e.trim())
  if (!list.length) return ''
  return `\n\nRéponse attendue par l'exercice (un exemple : l'élève peut dire autre chose) : ${list.join(' / ')}
Quand un passage de l'audio est ambigu entre deux mots qui se prononcent presque pareil (« pai » / « país », « sábado passado » / « semana passada », « avó » / « avô »), écris celui qui va avec la réponse attendue et le sens de la phrase. Mais si l'élève a clairement dit un autre mot, une autre terminaison de verbe ou un autre accord, écris ce qu'il a VRAIMENT dit : ses fautes doivent rester visibles.${draft ? `\nPremière transcription en direct (peut contenir des erreurs de reconnaissance) : ${draft}` : ''}`
}

export async function transcribeAudio(key: string, audioBase64: string, recordedType: string, context = '', prompt = TRANSCRIBE_PROMPT, expected: string[] = [], draft = ''): Promise<string> {
  const hint = (context ? `\n\nPour t'aider à reconnaître les mots portugais, voici ce que l'élève a à l'écran :\n${context.slice(0, 1500)}` : '') + expectedHint(expected, draft)
  const variants = audioMimeVariants(recordedType).map((mimeType): GenMsg[] => [
    { role: 'user', parts: [{ inlineData: { mimeType, data: audioBase64 } }, { text: 'Transcris cet audio.' }] },
  ])
  const text = (await generate(key, prompt + hint, variants[0], { temperature: 0, maxOutputTokens: 600 }, () => undefined, variants.slice(1))).trim()
  return text === '(rien)' ? '' : text.replace(/^["«]\s*|\s*["»]$/g, '')
}

// ---------- Dictée : Sardi relit le texte en tenant compte de la réponse attendue ----------
/**
 * Relit ce que la dictée du téléphone a écrit et remplace seulement les mots qui sonnent presque
 * pareil qu'un mot attendu et vont moins bien dans la phrase (core/expectedSpeech.ts).
 * Null : rien à changer, déjà la réponse attendue, pas de clé ou de réseau, ou trop lent.
 */
export async function refineDictation(heard: string, expected: string[], question?: string, ms = 5000): Promise<string | null> {
  const key = getAiKey()
  if (!key || isOffline() || !heard.trim() || !expected.some((e) => e.trim())) return null
  if (matchesExpected(heard, expected)) return null
  const timeout = new Promise<null>((r) => setTimeout(() => r(null), ms))
  const ask = generate(key, DICTATION_FIX_PROMPT, [{ role: 'user', parts: [{ text: dictationFixRequest(heard, expected, question) }] }], { temperature: 0, maxOutputTokens: 300 }, () => undefined)
    .then((raw) => acceptFix(heard, raw))
    .catch(() => null)
  return Promise.race([ask, timeout])
}

// ---------- Réponse orale libre : Sardi juge si elle est valable ----------
export interface SpokenVerdict {
  /** La réponse répond à la question et se dit ainsi en portugais du Portugal. */
  ok: boolean
  /** Phrase corrigée (vide si rien à corriger). */
  fixed: string
  /** Une phrase courte en français pour l'élève. */
  note: string
  /** Nature de la faute principale : conjugaison, autre chose (vocabulaire, article…), ou aucune. */
  fault?: 'verbe' | 'autre' | 'aucune'
  /** Verbes mal conjugués, tels que Sardi les décrit (vérifiés ensuite par resolveSlips). */
  verbs?: unknown[]
}

export const JUDGE_PROMPT = `Tu corriges la réponse ORALE d'un élève francophone (niveau A2) qui apprend le portugais du Portugal (pt-PT).
On lui a posé une question (ou dit une réplique) en portugais ; il a répondu librement, au micro. Le texte de sa réponse vient de la dictée du téléphone : pas de ponctuation ni d'accents fiables, majuscules au hasard, parfois un mot mal reconnu.
La « réponse modèle » n'est qu'UN exemple. L'élève a le droit de répondre autre chose : non au lieu de oui, une autre information, un autre verbe, une phrase plus courte ou plus longue. C'est une conversation : seule compte la validité de SA réponse.
Compte la réponse JUSTE (ok = true) si :
- elle répond à la question de façon sensée (même brièvement, même par la négative, même si elle invente une autre situation) ;
- elle est compréhensible et grammaticalement correcte en portugais du Portugal (conjugaison, accords, prépositions).
Sois indulgent avec : accents, ponctuation, majuscules, hésitations (« hum », « euh », mots répétés), un mot visiblement mal transcrit par la dictée quand le reste montre ce que l'élève a voulu dire.
Compte FAUX (ok = false) : une réponse hors sujet, en français, incompréhensible, ou avec une vraie faute de grammaire (mauvaise personne, mauvais temps, ser/estar, accord faux).
Une forme seulement brésilienne (gérondif « estou fazendo », « você » en tutoiement…) : ok = true, mais signale-la dans la remarque avec la forme du Portugal.
Verbes : liste chaque verbe MAL CONJUGUÉ dans la réponse de l'élève (mauvais temps, mauvaise personne, forme qui n'existe pas comme « fazi » ou « di »). N'y mets PAS : un autre temps correct qui répond aussi à la question (« fui » au lieu de « ia » si ça a du sens), le choix d'un autre verbe (ser/estar, saber/conhecer : c'est du vocabulaire), une erreur d'article, d'accord de nom, de préposition ou d'accent, ni un mot mal transcrit par la dictée.
Réponds UNIQUEMENT avec ce JSON :
{"ok": true ou false, "corrige": "la phrase de l'élève corrigée en pt-PT, avec accents et ponctuation (chaîne vide si elle était déjà juste)", "remarque": "une phrase courte en français, bienveillante : ce qui va, ou la faute à corriger", "faute": "verbe" (conjugaison) ou "autre" ou "aucune", "verbes": [{"dit": "forme dite", "correct": "forme juste dans cette phrase", "infinitif": "infinitif", "temps": "un des temps de la liste", "personne": "eu, tu, ele, nós ou eles"}] (liste vide si aucun)}`

/** Lit le JSON renvoyé par Sardi (parfois entouré de ```json). */
export function parseVerdict(raw: string): SpokenVerdict | null {
  const m = raw.match(/\{[\s\S]*\}/)
  if (!m) return null
  try {
    const d = JSON.parse(m[0]) as { ok?: unknown; corrige?: unknown; remarque?: unknown; faute?: unknown; verbes?: unknown }
    if (typeof d.ok !== 'boolean') return null
    const fault = d.faute === 'verbe' || d.faute === 'autre' || d.faute === 'aucune' ? d.faute : undefined
    return {
      ok: d.ok,
      fixed: typeof d.corrige === 'string' ? d.corrige.trim() : '',
      note: typeof d.remarque === 'string' ? d.remarque.trim() : '',
      ...(fault ? { fault } : {}),
      // Une réponse juste n'a pas de verbe mal conjugué.
      verbs: !d.ok && Array.isArray(d.verbes) ? d.verbes : [],
    }
  } catch {
    return null
  }
}

/**
 * Juge une réponse orale libre. Renvoie null quand Sardi ne peut pas juger (pas de clé, pas de
 * réseau, Google indisponible) : l'écran propose alors de se juger soi-même.
 */
export async function judgeSpokenAnswer(q: { question: string; model: string; said: string; context?: string }): Promise<SpokenVerdict | null> {
  const key = getAiKey()
  if (!key || isOffline()) return null
  const text = [
    q.context ? `Contexte : ${q.context}` : '',
    `Question : ${q.question}`,
    `Réponse modèle (un exemple parmi d'autres) : ${q.model}`,
    `Réponse de l'élève (dictée) : ${q.said}`,
    `Temps possibles pour « verbes » : ${slipTenses(verbData()).join(' ; ')}`,
  ]
    .filter(Boolean)
    .join('\n')
  try {
    const raw = await generate(key, JUDGE_PROMPT, [{ role: 'user', parts: [{ text }] }], { temperature: 0, maxOutputTokens: 500, responseMimeType: 'application/json' }, () => undefined)
    return parseVerdict(raw)
  } catch {
    return null
  }
}

/**
 * Juge une traduction de phrase (core/phrase.ts). Null quand Sardi ne peut pas juger (pas de clé,
 * pas de réseau, Google indisponible, réponse illisible) : l'écran propose alors de se juger soi-même.
 */
export async function judgePhrase(src: PhraseSource, item: Item, given: string, attempt: number): Promise<PhraseVerdict | null> {
  const key = getAiKey()
  if (!key || isOffline()) return null
  try {
    const raw = await generate(key, PHRASE_JUDGE_PROMPT, [{ role: 'user', parts: [{ text: phraseJudgeRequest(src, item, given, attempt) }] }], { temperature: 0, maxOutputTokens: 600, responseMimeType: 'application/json' }, () => undefined)
    return parsePhraseVerdict(raw)
  } catch {
    return null
  }
}

/** Nouvelle phrase à traduire pour un mot (null : on garde l'exemple du mot). Abandonne au bout de `ms`. */
/**
 * Phrase nouvelle inventée par Sardi avec les seuls mots appris (`known`). `fits` vérifie la
 * phrase portugaise reçue : une phrase avec un mot jamais appris est refusée. Deux essais en
 * parallèle, le premier qui passe ; null sinon (ou sans clé, sans réseau, trop long).
 */
export async function makePhrase(item: Item, avoid: string[], known: string[], fits: (pt: string) => boolean, ms = 7000): Promise<PhraseSource | null> {
  const key = getAiKey()
  if (!key || isOffline()) return null
  const one = () =>
    generate(key, PHRASE_MAKER_PROMPT, [{ role: 'user', parts: [{ text: phraseMakerRequest(item, avoid, known) }] }], { temperature: 0.9, maxOutputTokens: 300, responseMimeType: 'application/json' }, () => undefined)
      .then((raw) => {
        const src = parsePhraseSource(raw, item)
        return src && fits(src.pt) ? src : Promise.reject(new Error('mot inconnu'))
      })
  const timeout = new Promise<null>((r) => setTimeout(() => r(null), ms))
  const ask = Promise.any([one(), one()]).catch(() => null)
  return Promise.race([ask, timeout])
}

/** Brouillon d'histoire (JSON brut) écrit par Sardi avec les mots donnés. Lève une erreur sans clé ni réseau. */
export async function askStoryDraft(request: string): Promise<string> {
  const key = getAiKey()
  if (!key) throw new Error('Ajoute ta clé Gemini (Réglages) pour que Sardi écrive des histoires.')
  return generate(key, STORY_GEN_PROMPT, [{ role: 'user', parts: [{ text: request }] }], { temperature: 0.9, maxOutputTokens: 1200, responseMimeType: 'application/json' }, () => undefined)
}

/** Astuce mnémotechnique pour un mot difficile. Lève une erreur sans clé ni réseau. */
export async function askMnemonic(item: Item, avoid: string[] = []): Promise<string> {
  const key = getAiKey()
  if (!key) throw new Error('Pas de clé')
  const raw = await generate(key, MNEMO_PROMPT, [{ role: 'user', parts: [{ text: mnemoRequest(item, avoid) }] }], { temperature: avoid.length ? 1 : 0.8, maxOutputTokens: 200 }, () => undefined)
  const t = cleanMnemo(raw)
  if (!t) throw new Error('Réponse vide')
  return t
}

/** Fiche de révision d'une explication de Sardi. Lève une erreur sans clé, sans réseau ou si la réponse est illisible. */
export async function askFiche(answer: string, question?: string, context?: string): Promise<Fiche> {
  const key = getAiKey()
  if (!key) throw new Error('Ajoute ta clé Gemini (Réglages) pour que Sardi fasse des fiches.')
  const req = ficheRequest(answer, question, context)
  for (let i = 0; i < 2; i++) {
    const raw = await generate(key, FICHE_PROMPT, [{ role: 'user', parts: [{ text: req }] }], { temperature: 0.2, maxOutputTokens: 900, responseMimeType: 'application/json' }, () => undefined)
    const f = parseFicheJSON(raw)
    if (f) return f
  }
  throw new Error('Sardi n’a pas réussi à faire la fiche. Réessaie.')
}

// ---------- Ouverture du robot et contexte de la page ----------
let state: { open: boolean; context: string; initial?: ChatMsg[]; seq: number } = { open: false, context: '', seq: 0 }
const subs = new Set<() => void>()
const emit = () => subs.forEach((f) => f())
/** Ouvre le robot ; `initial` reprend une conversation (ex. réponses reçues après un envoi différé). */
export function openTutor(context: string, initial?: ChatMsg[]) {
  if (initial) {
    state = { open: true, context, initial, seq: state.seq + 1 }
    emit()
    return
  }
  // « Capture » de l'écran : tout le texte visible au moment du clic, en plus de la fiche.
  let screen = ''
  try {
    const root = document.querySelector('.session, .app, body') as HTMLElement | null
    screen = (root?.innerText ?? '').replace(/\n{2,}/g, '\n').slice(0, 3000)
  } catch {
    /* rien */
  }
  state = { open: true, context: screen ? `${context}\n\nTexte affiché à l’écran :\n${screen}` : context, seq: state.seq + 1 }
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
