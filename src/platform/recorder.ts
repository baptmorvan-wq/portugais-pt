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
