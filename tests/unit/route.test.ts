import { describe, expect, it } from 'vitest'
import { buildRoute, districtName, stopWordIds, STOP_SIZE, STOPS_PER_DISTRICT } from '../../src/core/route'

describe('parcours en tram', () => {
  it('place le tram sur le bon arrêt et le bon quartier', () => {
    const r = buildRoute(67, 555)
    expect(r.current).toBe(13)
    expect(r.currentDistrict).toBe(1)
    expect(r.districts[1].name).toBe('Graça')
    expect(r.districts[1].done).toBe(3)
    const cur = r.districts[1].stops[3]
    expect(cur).toMatchObject({ index: 13, state: 'current', learned: 2, size: STOP_SIZE })
    expect(r.districts[1].stops[4].state).toBe('locked')
    expect(r.districts[0].stops.every((s) => s.state === 'done')).toBe(true)
  })

  it('couvre tous les mots, le dernier arrêt peut être plus court', () => {
    const r = buildRoute(0, 553)
    const stops = r.districts.flatMap((d) => d.stops)
    expect(stops.length).toBe(Math.ceil(553 / STOP_SIZE))
    expect(stops.reduce((a, s) => a + s.size, 0)).toBe(553)
    expect(r.districts[0].stops.length).toBe(STOPS_PER_DISTRICT)
    expect(stops[0].state).toBe('current')
  })

  it('tout appris : aucun arrêt en cours', () => {
    const r = buildRoute(30, 30)
    expect(r.current).toBe(-1)
    expect(r.districts.flatMap((d) => d.stops).every((s) => s.state === 'done')).toBe(true)
  })

  it('nomme les quartiers au-delà de la liste', () => {
    expect(districtName(0)).toBe('Martim Moniz')
    expect(districtName(12)).toBe('Martim Moniz 2')
  })

  it('retrouve les mots d’un arrêt d’après l’ordre d’apprentissage', () => {
    const order = Array.from({ length: 12 }, (_, i) => ({ id: `w${i}`, learnedAt: new Date(2026, 0, 1, 0, 12 - i) }))
    // w11 a été appris en premier.
    expect(stopWordIds(order, 0)).toEqual(['w11', 'w10', 'w9', 'w8', 'w7'])
    expect(stopWordIds(order, 2)).toEqual(['w1', 'w0'])
  })
})
