import { acquireMic, beginCapture, endCapture, releaseMic } from './mic'
import { stop as stopSpeaking } from './tts'

// Reconnaissance vocale (Web Speech API). Sur iPhone elle passe par la dictée
// d'Apple et peut échouer en silence : on impose un délai maximum et on
// propose toujours l'enregistrement comme solution de repli.

interface SR extends EventTarget {
  lang: string
  interimResults: boolean
  maxAlternatives: number
  continuous: boolean
  start(): void
  stop(): void
  abort(): void
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null
  onerror: ((e: { error: string }) => void) | null
  onend: (() => void) | null
}

function ctor(): (new () => SR) | null {
  const w = window as unknown as Record<string, unknown>
  return (w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null) as (new () => SR) | null
}

export function sttSupported(): boolean {
  return typeof window !== 'undefined' && !!ctor()
}

export type SttOutcome =
  | { kind: 'result'; transcripts: string[] }
  | { kind: 'nothing' } // aucun son reconnu
  | { kind: 'timeout' } // la reconnaissance n'a rien renvoyé (bug iOS connu)
  | { kind: 'denied' } // micro ou dictée refusés
  | { kind: 'unsupported' }
  | { kind: 'offline' } // la reconnaissance a besoin du réseau (pas de dictée sur l'appareil)
  | { kind: 'error'; message: string }

let active: SR | null = null
let finishNow: (() => void) | null = null
let cancelNow: (() => void) | null = null

export function cancelListening() {
  if (cancelNow) return cancelNow()
  try {
    active?.abort()
  } catch {
    /* rien */
  }
  active = null
}

/** L'utilisateur a fini de parler : on garde ce qui a déjà été reconnu. */
export function stopListening() {
  finishNow?.()
}

/**
 * Écoute une phrase. Sur iPhone la dictée renvoie souvent des résultats
 * intermédiaires puis se termine sans résultat « final » : on garde donc le
 * dernier texte reconnu, on attend un peu après la fin, et on s'arrête au plus
 * tard après `timeoutMs`.
 */
export interface ListenOptions {
  /** Durée maximale d'écoute. */
  timeoutMs?: number
  /** Silence après le dernier mot reconnu au bout duquel on valide tout seul. */
  silenceMs?: number
  /** Valide immédiatement dès que ce qui est entendu convient (ex. le mot attendu). */
  accept?: (transcripts: string[]) => boolean
}

export function listenOnce(opts: number | ListenOptions = 10000): Promise<SttOutcome> {
  const { timeoutMs = 10000, silenceMs = 1300, accept } = typeof opts === 'number' ? { timeoutMs: opts } : opts
  const C = ctor()
  if (!C) return Promise.resolve({ kind: 'unsupported' })
  // Un son encore en lecture (mot prononcé, synthèse) peut bloquer la dictée d'iOS : on coupe tout.
  stopSpeaking()
  if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel()
  beginCapture()
  return new Promise((resolve) => {
    let settled = false
    let heard: string[] = []
    let silence: ReturnType<typeof setTimeout> | undefined
    let rec: SR | null = null
    let retried = false
    const finish = (o: SttOutcome) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      clearTimeout(silence)
      if (rec) {
        rec.onresult = rec.onerror = rec.onend = null
        try {
          rec.abort()
        } catch {
          /* rien */
        }
      }
      if (active === rec) active = null
      finishNow = null
      cancelNow = null
      // Fin de l'écoute : on rend le haut-parleur et les sons de l'app.
      endCapture()
      resolve(o)
    }
    const withHeard = (otherwise: SttOutcome): SttOutcome =>
      heard.some((t) => t.trim()) ? { kind: 'result', transcripts: heard } : otherwise
    let startedAt = 0
    /**
     * Sur iPhone, la dictée s'arrête parfois aussitôt lancée sans rien entendre (le temps que
     * l'audio bascule sur le micro). Dans ce cas, on la relance une fois, sans rien demander.
     */
    const failedFast = () => !retried && !settled && !heard.some((t) => t.trim()) && Date.now() - startedAt < 1500
    const retry = () => {
      retried = true
      if (rec) rec.onresult = rec.onerror = rec.onend = null
      setTimeout(() => {
        if (!settled) launch()
      }, 300)
    }
    const launch = () => {
      const r = new C()
      rec = r
      active = r
      const stopQuietly = () => {
        try {
          r.abort()
        } catch {
          /* rien */
        }
      }
      r.lang = 'pt-PT'
      r.interimResults = true
      r.continuous = false
      r.maxAlternatives = 5
      r.onresult = (e) => {
        // Concatène tous les segments ; garde les alternatives du dernier.
        const n = e.results.length
        let prefix = ''
        for (let i = 0; i < n - 1; i++) prefix += (e.results[i][0]?.transcript ?? '') + ' '
        const last = e.results[n - 1]
        const alts: string[] = []
        if (last) for (let i = 0; i < last.length; i++) alts.push((prefix + last[i].transcript).trim())
        if (alts.some((a) => a)) heard = alts
        const isFinal = (last as unknown as { isFinal?: boolean })?.isFinal
        // Le bon mot est déjà reconnu, ou la phrase est finie : on valide sans attendre un appui.
        if ((isFinal && heard.some((t) => t.trim())) || (accept && heard.length && accept(heard))) {
          stopQuietly()
          finish(withHeard({ kind: 'nothing' }))
          return
        }
        // Sinon, on valide après un court silence (l'iPhone n'envoie souvent jamais de résultat « final »).
        clearTimeout(silence)
        if (heard.some((t) => t.trim()))
          silence = setTimeout(() => {
            stopQuietly()
            finish(withHeard({ kind: 'nothing' }))
          }, silenceMs)
      }
      r.onerror = (e) => {
        if (e.error === 'not-allowed' || e.error === 'service-not-allowed') finish(withHeard({ kind: 'denied' }))
        else if (e.error === 'network' || (e.error === 'language-not-supported' && navigator.onLine === false)) finish(withHeard({ kind: 'offline' }))
        else if (failedFast()) retry()
        else if (e.error === 'no-speech' || e.error === 'aborted' || e.error === 'audio-capture') finish(withHeard({ kind: 'nothing' }))
        else finish(withHeard({ kind: 'error', message: e.error }))
      }
      // Petit délai : sur iOS le résultat arrive parfois juste après la fin.
      r.onend = () => {
        if (failedFast()) return retry()
        setTimeout(() => finish(withHeard({ kind: 'nothing' })), 600)
      }
      startedAt = Date.now()
      try {
        r.start()
      } catch (err) {
        if (failedFast()) retry()
        else finish({ kind: 'error', message: String(err) })
      }
    }
    cancelNow = () => finish(withHeard({ kind: 'nothing' }))
    finishNow = () => {
      try {
        rec?.stop()
      } catch {
        /* rien */
      }
      setTimeout(() => finish(withHeard({ kind: 'nothing' })), 800)
    }
    const timer = setTimeout(() => {
      try {
        rec?.stop()
      } catch {
        /* rien */
      }
      setTimeout(() => finish(withHeard(navigator.onLine === false ? { kind: 'offline' } : { kind: 'timeout' })), 800)
    }, timeoutMs)
    // On touche d'abord le micro partagé (déjà autorisé, gardé ouvert) : sur iPhone, ça évite que
    // Safari redemande la permission à chaque écoute. Puis on le rend tout de suite (en sourdine)
    // pour que la dictée soit seule à écouter : deux écoutes en même temps la font échouer.
    void acquireMic()
      .then(() => releaseMic())
      .catch(() => undefined)
      .then(() => {
        if (!settled) launch()
      })
  })
}
