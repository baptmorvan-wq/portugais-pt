// Parcours de l'accueil : un trajet de tram à travers Lisbonne.
//
// Chaque arrêt = une leçon de STOP_SIZE nouveaux mots ; chaque quartier = STOPS_PER_DISTRICT arrêts.
// Les arrêts ne fixent pas une liste de mots à l'avance : l'ordre d'apprentissage reste celui
// de nextNewIds (fréquence + thèmes mélangés). L'arrêt n° k regroupe simplement les mots
// appris en k-ième position (par date d'apprentissage), ce qui permet de le rejouer.

export const STOP_SIZE = 5
export const STOPS_PER_DISTRICT = 10

/** Quartiers traversés, dans l'ordre (le trajet du 28, puis jusqu'à Belém). */
export const DISTRICTS = [
  'Martim Moniz',
  'Graça',
  'Alfama',
  'Sé',
  'Baixa',
  'Chiado',
  'Bica',
  'São Bento',
  'Estrela',
  'Campo de Ourique',
  'Prazeres',
  'Belém',
]

export function districtName(i: number): string {
  const base = DISTRICTS[i % DISTRICTS.length]
  const lap = Math.floor(i / DISTRICTS.length)
  return lap === 0 ? base : `${base} ${lap + 1}`
}

export type StopState = 'done' | 'current' | 'locked'

export interface RouteStop {
  /** Index global de l'arrêt (0 = premier arrêt). */
  index: number
  state: StopState
  /** Mots appris dans cet arrêt (0 à STOP_SIZE). */
  learned: number
  /** Nombre de mots de l'arrêt (le dernier peut être plus court). */
  size: number
}

export interface District {
  index: number
  name: string
  stops: RouteStop[]
  done: number
}

export interface Route {
  districts: District[]
  /** Index global de l'arrêt en cours (-1 si tout est appris). */
  current: number
  currentDistrict: number
}

/** Construit le parcours à partir du nombre de mots appris et du nombre total de mots. */
export function buildRoute(learned: number, total: number): Route {
  const totalStops = Math.max(1, Math.ceil(total / STOP_SIZE))
  const finished = learned >= total
  const current = finished ? -1 : Math.min(totalStops - 1, Math.floor(learned / STOP_SIZE))
  const districts: District[] = []
  for (let s = 0; s < totalStops; s++) {
    const d = Math.floor(s / STOPS_PER_DISTRICT)
    if (!districts[d]) districts[d] = { index: d, name: districtName(d), stops: [], done: 0 }
    const size = Math.min(STOP_SIZE, total - s * STOP_SIZE)
    const inStop = Math.max(0, Math.min(size, learned - s * STOP_SIZE))
    const state: StopState = inStop >= size ? 'done' : s === current ? 'current' : 'locked'
    districts[d].stops.push({ index: s, state, learned: inStop, size })
    if (state === 'done') districts[d].done++
  }
  const currentDistrict = current < 0 ? districts.length - 1 : Math.floor(current / STOPS_PER_DISTRICT)
  return { districts, current, currentDistrict }
}

/** Mots d'un arrêt déjà fait (pour le rejouer), d'après l'ordre d'apprentissage. */
export function stopWordIds(learnedOrder: { id: string; learnedAt: Date }[], stop: number): string[] {
  return [...learnedOrder]
    .sort((a, b) => new Date(a.learnedAt).getTime() - new Date(b.learnedAt).getTime() || a.id.localeCompare(b.id))
    .slice(stop * STOP_SIZE, (stop + 1) * STOP_SIZE)
    .map((c) => c.id)
}
