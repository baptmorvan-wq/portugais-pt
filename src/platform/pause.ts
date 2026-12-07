// « Je ne peux pas écouter » / « Je ne peux pas parler » (comme Duolingo) : pendant 15 minutes,
// les exercices passent à une version du même exercice faisable sans son ou sans micro.

export type PauseKind = 'audio' | 'mic'
export const PAUSE_MS = 15 * 60 * 1000
const KEY = 'fala.pauses'

function read(): Partial<Record<PauseKind, number>> {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Record<PauseKind, number>>
  } catch {
    return {}
  }
}

function write(p: Partial<Record<PauseKind, number>>) {
  try {
    localStorage.setItem(KEY, JSON.stringify(p))
  } catch {
    /* stockage plein ou privé : la pause ne dure que le temps de l'écran */
  }
  listeners.forEach((f) => f())
}

const listeners = new Set<() => void>()
/** Prévenir l'écran quand une pause commence ou s'arrête. */
export function onPauseChange(f: () => void): () => void {
  listeners.add(f)
  return () => listeners.delete(f)
}

export function isPaused(kind: PauseKind, now = Date.now()): boolean {
  return now < (read()[kind] ?? 0)
}

export function pause(kind: PauseKind, ms = PAUSE_MS, now = Date.now()) {
  write({ ...read(), [kind]: now + ms })
}

export function resume(kind: PauseKind) {
  const p = read()
  delete p[kind]
  write(p)
}
