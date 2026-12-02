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
  | { kind: 'error'; message: string }

let active: SR | null = null

export function cancelListening() {
  try {
    active?.abort()
  } catch {
    /* rien */
  }
  active = null
}

/** Écoute une seule phrase, avec un délai maximum (8 s par défaut). */
export function listenOnce(timeoutMs = 8000): Promise<SttOutcome> {
  const C = ctor()
  if (!C) return Promise.resolve({ kind: 'unsupported' })
  return new Promise((resolve) => {
    let settled = false
    const finish = (o: SttOutcome) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      active = null
      resolve(o)
    }
    const rec = new C()
    active = rec
    rec.lang = 'pt-PT'
    rec.interimResults = false
    rec.continuous = false
    rec.maxAlternatives = 5
    rec.onresult = (e) => {
      const alts: string[] = []
      const r = e.results[0]
      if (r) for (let i = 0; i < r.length; i++) alts.push(r[i].transcript)
      finish(alts.length ? { kind: 'result', transcripts: alts } : { kind: 'nothing' })
    }
    rec.onerror = (e) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') finish({ kind: 'denied' })
      else if (e.error === 'no-speech' || e.error === 'aborted') finish({ kind: 'nothing' })
      else finish({ kind: 'error', message: e.error })
    }
    rec.onend = () => finish({ kind: 'nothing' })
    const timer = setTimeout(() => {
      try {
        rec.abort()
      } catch {
        /* rien */
      }
      finish({ kind: 'timeout' })
    }, timeoutMs)
    try {
      rec.start()
    } catch (err) {
      finish({ kind: 'error', message: String(err) })
    }
  })
}
