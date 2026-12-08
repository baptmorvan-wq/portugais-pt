import { Drawn, type DrawnName } from './Drawn'

/** Récompenses animées : dessins encrés de Fala (plus d'emoji animé). */
export type AnimName = 'fire' | 'star' | 'trophy' | 'party'

const DRAWING: Record<AnimName, DrawnName> = { fire: 'flame', star: 'star', trophy: 'trophy', party: 'party' }

/** Gardé pour compatibilité : les dessins sont dans le code, rien à précharger. */
export function preloadAnim(..._names: AnimName[]) {}

/** Affiche le dessin animé en CSS (la flamme vit en continu, l'étoile arrive puis scintille). */
export function Lottie({ name, size = 48, className = '' }: { name: AnimName; size?: number; loop?: boolean; className?: string }) {
  return <Drawn name={DRAWING[name]} size={size} className={`pop ${className}`} />
}
