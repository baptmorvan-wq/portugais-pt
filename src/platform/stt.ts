import { acquireMic, releaseMic } from './mic'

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

type AudioSessionNav = { audioSession?: { type: string } }
/** iOS : une session audio « playback » coupe le micro ; on passe en lecture + enregistrement. */
function setAudioSession(type: string) {
  try {
    const nav = navigator as unknown as AudioSessionNav
    if (nav.audioSession) nav.audioSession.type = type
  } catch {
    /* rien */
  }
}

export function cancelListening() {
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
  if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel()
  setAudioSession('play-and-record')
  return new Promise((resolve) => {
    let settled = false
    let heard: string[] = []
    let silence: ReturnType<typeof setTimeout> | undefined
    const finish = (o: SttOutcome) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      clearTimeout(silence)
      active = null
      finishNow = null
      resolve(o)
    }
    const withHeard = (otherwise: SttOutcome): SttOutcome =>
      heard.some((t) => t.trim()) ? { kind: 'result', transcripts: heard } : otherwise
    const rec = new C()
    active = rec
    const stopQuietly = () => {
      try {
        rec.abort()
      } catch {
        /* rien */
      }
    }
    rec.lang = 'pt-PT'
    rec.interimResults = true
    rec.continuous = false
    rec.maxAlternatives = 5
    rec.onresult = (e) => {
      // Concatène tous les segments ; garde les alternatives du dernier.
      const n = e.results.length
      let prefix = ''
      for (let i = 0; i < n - 1; i++) prefix += (e.results[i][0]?.transcript ?? '') + ' '
      const last = e.results[n - 1]
      const alts: string[] = []
      if (last) for (let i = 0; i < last.length; i++) alts.push((prefix + last[i].transcript).trim())
      if (alts.length) heard = alts
      const isFinal = (last as unknown as { isFinal?: boolean })?.isFinal
      // Le bon mot est déjà reconnu, ou la phrase est finie : on valide sans attendre un appui.
      if (isFinal || (accept && heard.length && accept(heard))) {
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
    rec.onerror = (e) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') finish(withHeard({ kind: 'denied' }))
      else if (e.error === 'no-speech' || e.error === 'aborted') finish(withHeard({ kind: 'nothing' }))
      else if (e.error === 'network' || (e.error === 'language-not-supported' && navigator.onLine === false)) finish(withHeard({ kind: 'offline' }))
      else finish(withHeard({ kind: 'error', message: e.error }))
    }
    // Petit délai : sur iOS le résultat arrive parfois juste après la fin.
    rec.onend = () => setTimeout(() => finish(withHeard({ kind: 'nothing' })), 600)
    finishNow = () => {
      try {
        rec.stop()
      } catch {
        /* rien */
      }
      setTimeout(() => finish(withHeard({ kind: 'nothing' })), 800)
    }
    const timer = setTimeout(() => {
      try {
        rec.stop()
      } catch {
        /* rien */
      }
      setTimeout(() => finish(withHeard(navigator.onLine === false ? { kind: 'offline' } : { kind: 'timeout' })), 800)
    }, timeoutMs)
    // On ouvre d'abord le micro partagé (déjà autorisé, gardé ouvert) : sur iPhone, ça évite que
    // Safari redemande la permission à chaque écoute. Puis on le remet en sourdine pour laisser
    // la reconnaissance vocale l'utiliser.
    void acquireMic()
      .then(() => releaseMic())
      .catch(() => undefined)
      .then(() => {
        if (settled) return
        setAudioSession('play-and-record')
        try {
          rec.start()
        } catch (err) {
          finish({ kind: 'error', message: String(err) })
        }
      })
  })
}
