// Dictée en direct : le son du micro part en continu chez Google (Gemini Live, modèle de
// transcription gratuit avec la même clé) et le texte revient pendant qu'on parle.
// Si la connexion échoue, la dictée retombe sur l'ancien chemin : enregistrement entier,
// transcrit à la fin (voir recorder.ts / transcribeAudio).

export const LIVE_MODEL = 'gemini-3.5-transcribe-live'
const WS_URL = 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent'
const RATE = 16000

/**
 * Ajoute un morceau de texte reçu à ce qu'on a déjà. Selon les versions, Google renvoie soit
 * tout le texte depuis le début (« cumulatif »), soit seulement la suite : on gère les deux.
 */
export function mergePiece(prev: string, piece: string): string {
  if (!piece) return prev
  if (!prev) return piece
  const norm = (x: string) => x.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
  const p = norm(prev)
  const n = norm(piece)
  if (!n) return prev
  if (n.startsWith(p)) return piece // le morceau reprend tout depuis le début
  if (p.startsWith(n) || p.endsWith(n)) return prev // déjà reçu
  const sep = /\s$/.test(prev) || /^[\s,.!?;:)]/.test(piece) ? '' : ' '
  return prev + sep + piece
}

/** Nettoie les espaces (Google colle parfois un espace avant la ponctuation). */
export function tidy(t: string): string {
  return t
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.)])/g, '$1')
    .replace(/\s+([?!;:])/g, ' $1')
    .trim()
}

/** Ramène le son à 16 kHz, 16 bits (ce que Google attend). */
export function toPcm16(input: Float32Array, inRate: number): Int16Array {
  const ratio = inRate / RATE
  const len = Math.floor(input.length / ratio)
  const out = new Int16Array(len)
  for (let i = 0; i < len; i++) {
    const a = Math.floor(i * ratio)
    const b = Math.min(input.length, Math.floor((i + 1) * ratio))
    let s = 0
    for (let j = a; j < b; j++) s += input[j]
    const v = Math.max(-1, Math.min(1, s / Math.max(1, b - a)))
    out[i] = v < 0 ? v * 0x8000 : v * 0x7fff
  }
  return out
}

function b64(bytes: Uint8Array): string {
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}

// Mots qui n'existent qu'en espagnol (jamais en portugais ni en français courant).
const SPANISH_ONLY = new Set(
  'y el los del muy pero hoy estoy están tengo tienes tiene quiero quieres puedo puedes bueno buena gracias usted ustedes yo ella ellos hay hace nosotros también aquí allí ahora mucho mucha poco cuando cuál señor señora niño niña hablar trabajo calle siempre'
    .split(' '),
)

/**
 * Vrai si la dictée a visiblement écrit de l'espagnol (ñ, ¿, ¡, ou plusieurs mots
 * qui n'existent qu'en espagnol) : on retranscrit alors l'enregistrement en portugais.
 */
export function looksSpanish(t: string): boolean {
  if (/[ñ¿¡]/i.test(t)) return true
  const words = t.toLowerCase().match(/\p{L}+/gu) ?? []
  if (!words.length) return false
  const hits = words.filter((w) => SPANISH_ONLY.has(w)).length
  return hits >= 2 || (hits === 1 && words.length <= 4)
}

export interface LiveTranscriber {
  /** Fin de la dictée : attend les derniers mots puis renvoie tout le texte (vide si ça n'a pas marché). */
  end: () => Promise<string>
  cancel: () => void
  /** Vrai si la connexion est tombée (on se sert alors de l'enregistrement). */
  failed: () => boolean
}

type Ctx = typeof AudioContext

/**
 * Lance la transcription en direct sur un flux micro déjà ouvert.
 * `onText` reçoit tout le texte reconnu jusqu'ici, à chaque nouveau mot.
 * `onFail` est appelé une fois si la connexion ne marche pas.
 */
export function startLiveTranscription(
  key: string,
  stream: MediaStream,
  onText: (t: string) => void,
  onFail: () => void = () => undefined,
  languages: string[] = ['fr-FR', 'pt-PT'],
): LiveTranscriber {
  let done = false
  let broken = false
  let ready = false
  let finalText = '' // phrases terminées
  let pending = '' // phrase en cours (provisoire)
  let lastMsg = 0
  const queue: string[] = []
  let resolveEnd: ((t: string) => void) | null = null
  const text = () => tidy(mergePiece(finalText, pending))

  const fail = () => {
    if (broken) return
    broken = true
    cleanup()
    onFail()
    resolveEnd?.(text())
  }

  // Son : un AudioContext qui lit le micro et envoie des paquets de ~100 ms.
  const AC = (window.AudioContext ?? (window as unknown as { webkitAudioContext?: Ctx }).webkitAudioContext) as Ctx | undefined
  let ctx: AudioContext | null = null
  let proc: ScriptProcessorNode | null = null
  let src: MediaStreamAudioSourceNode | null = null
  let ws: WebSocket | null = null

  const send = (data: string) => {
    if (ready && ws?.readyState === WebSocket.OPEN) ws.send(data)
    else if (queue.length < 150) queue.push(data) // ~15 s gardées le temps de se connecter
  }

  function cleanup() {
    try {
      proc?.disconnect()
      src?.disconnect()
    } catch {
      /* rien */
    }
    if (proc) proc.onaudioprocess = null
    void ctx?.close().catch(() => undefined)
    ctx = null
    proc = null
    src = null
    if (ws) {
      ws.onmessage = ws.onerror = ws.onclose = null
      try {
        ws.close()
      } catch {
        /* rien */
      }
    }
  }

  try {
    if (!AC || typeof WebSocket === 'undefined') throw new Error('non pris en charge')
    ctx = new AC()
    void ctx.resume().catch(() => undefined)
    src = ctx.createMediaStreamSource(stream)
    proc = ctx.createScriptProcessor(4096, 1, 1)
    const silent = ctx.createGain()
    silent.gain.value = 0
    proc.onaudioprocess = (e) => {
      if (done || broken) return
      const pcm = toPcm16(e.inputBuffer.getChannelData(0), e.inputBuffer.sampleRate)
      send(JSON.stringify({ realtimeInput: { audio: { data: b64(new Uint8Array(pcm.buffer)), mimeType: `audio/pcm;rate=${RATE}` } } }))
    }
    src.connect(proc)
    proc.connect(silent)
    silent.connect(ctx.destination)

    ws = new WebSocket(`${WS_URL}?key=${encodeURIComponent(key)}`)
    ws.onopen = () => {
      ws?.send(
        JSON.stringify({
          setup: {
            model: `models/${LIVE_MODEL}`,
            generationConfig: { responseModalities: ['TEXT'] },
            // Langues imposées : sans elles, Google devine la langue et prend souvent
            // le portugais d'un francophone pour de l'espagnol.
            inputAudioTranscription: { languageCodes: languages },
          },
        }),
      )
    }
    ws.onmessage = async (ev) => {
      const raw = typeof ev.data === 'string' ? ev.data : ev.data instanceof Blob ? await ev.data.text() : new TextDecoder().decode(ev.data as ArrayBuffer)
      let msg: Record<string, unknown>
      try {
        msg = JSON.parse(raw)
      } catch {
        return
      }
      lastMsg = Date.now()
      if ('setupComplete' in msg) {
        ready = true
        clearTimeout(setupTimer)
        while (queue.length && ws?.readyState === WebSocket.OPEN) ws.send(queue.shift() as string)
        if (done) ws?.send(JSON.stringify({ realtimeInput: { audioStreamEnd: true } }))
        return
      }
      const sc = (msg.serverContent ?? {}) as { interimInputTranscription?: { text?: string }; inputTranscription?: { text?: string } }
      const fin = sc.inputTranscription?.text
      const interim = sc.interimInputTranscription?.text
      if (fin) {
        finalText = mergePiece(finalText, fin)
        pending = ''
      } else if (interim) {
        // Une hypothèse qui commence comme la précédente la remplace (le modèle a corrigé un mot).
        const first = (x: string) => x.toLowerCase().match(/[\p{L}\p{N}]+/u)?.[0] ?? ''
        pending = pending && first(interim) === first(pending) ? interim : mergePiece(pending, interim)
        // Une hypothèse qui reprend aussi les phrases déjà finies : on ne la double pas.
        if (finalText && tidy(pending).toLowerCase().startsWith(tidy(finalText).toLowerCase())) {
          pending = tidy(pending).slice(tidy(finalText).length)
        }
      } else return
      onText(text())
    }
    ws.onerror = () => fail()
    ws.onclose = () => {
      if (!done || !ready) fail()
      else resolveEnd?.(text())
    }
  } catch {
    queueMicrotask(fail)
  }
  // Pas de réponse de Google au bout de 5 s : on abandonne le direct.
  const setupTimer = setTimeout(() => {
    if (!ready) fail()
  }, 5000)

  return {
    failed: () => broken,
    cancel: () => {
      done = true
      clearTimeout(setupTimer)
      cleanup()
    },
    end: () => {
      done = true
      if (broken) return Promise.resolve(text())
      return new Promise<string>((resolve) => {
        let settled = false
        resolveEnd = (t) => {
          if (settled) return
          settled = true
          clearInterval(poll)
          clearTimeout(setupTimer)
          cleanup()
          resolve(t)
        }
        try {
          proc?.disconnect()
        } catch {
          /* rien */
        }
        if (ready) ws?.send(JSON.stringify({ realtimeInput: { audioStreamEnd: true } }))
        // On attend les derniers mots : on s'arrête dès que Google se tait 0,9 s (2,5 s au plus).
        const t0 = Date.now()
        lastMsg = Math.max(lastMsg, t0)
        const poll = setInterval(() => {
          const now = Date.now()
          if (now - lastMsg > 900 || now - t0 > 2500) resolveEnd?.(text())
        }, 100)
      })
    },
  }
}
