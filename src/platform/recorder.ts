// Enregistrement de la voix (repli quand la reconnaissance vocale échoue) :
// tu t'enregistres, tu réécoutes ta voix puis le modèle, et tu juges toi-même.

export function recorderSupported(): boolean {
  return typeof window !== 'undefined' && typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia
}

export interface Recording {
  url: string
  stop: () => void
}

export async function startRecording(): Promise<{ stop: () => Promise<string> }> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
  const type = ['audio/mp4', 'audio/webm', ''].find((t) => !t || MediaRecorder.isTypeSupported(t)) ?? ''
  const rec = new MediaRecorder(stream, type ? { mimeType: type } : undefined)
  const chunks: Blob[] = []
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data)
  rec.start()
  return {
    stop: () =>
      new Promise<string>((resolve) => {
        rec.onstop = () => {
          stream.getTracks().forEach((t) => t.stop())
          // On utilise le type réellement produit (peut différer de celui demandé).
          resolve(URL.createObjectURL(new Blob(chunks, { type: rec.mimeType || type || 'audio/mp4' })))
        }
        rec.stop()
      }),
  }
}

// ---------- Dictée au robot : on garde l'audio brut pour l'envoyer à Gemini ----------

type AudioSessionNav = { audioSession?: { type: string } }
function setAudioSession(type: string) {
  try {
    const nav = navigator as unknown as AudioSessionNav
    if (nav.audioSession) nav.audioSession.type = type
  } catch {
    /* rien */
  }
}

export interface Dictation {
  /** Arrête et renvoie l'audio (base64 sans en-tête) et son type réel. */
  finish: () => Promise<{ base64: string; type: string; seconds: number }>
  /** Abandonne sans rien garder. */
  cancel: () => void
}

function blobToBase64(b: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result).replace(/^data:[^,]*,/, ''))
    r.onerror = () => reject(r.error)
    r.readAsDataURL(b)
  })
}

export async function startDictation(): Promise<Dictation> {
  if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel()
  setAudioSession('play-and-record')
  let stream: MediaStream
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
  } catch (e) {
    setAudioSession('playback')
    throw e
  }
  const type = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', ''].find((t) => !t || MediaRecorder.isTypeSupported(t)) ?? ''
  const rec = new MediaRecorder(stream, type ? { mimeType: type, audioBitsPerSecond: 64000 } : undefined)
  const chunks: Blob[] = []
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data)
  const t0 = Date.now()
  rec.start(250)
  const release = () => {
    stream.getTracks().forEach((t) => t.stop())
    setAudioSession('playback')
  }
  return {
    finish: () =>
      new Promise((resolve, reject) => {
        rec.onstop = async () => {
          release()
          const realType = rec.mimeType || type || 'audio/mp4'
          try {
            resolve({ base64: await blobToBase64(new Blob(chunks, { type: realType })), type: realType, seconds: (Date.now() - t0) / 1000 })
          } catch (err) {
            reject(err)
          }
        }
        if (rec.state === 'inactive') rec.onstop(new Event('stop'))
        else rec.stop()
      }),
    cancel: () => {
      rec.onstop = null
      try {
        if (rec.state !== 'inactive') rec.stop()
      } catch {
        /* rien */
      }
      release()
    },
  }
}
