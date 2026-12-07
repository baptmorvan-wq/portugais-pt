// Changements tirés du rapport « Fala face à Anki et aux méthodes » (07/12/2026) :
// plafond de nouveaux mots par jour, coupé quand les révisions s'accumulent, et journal des notes FSRS.
import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { db, useDatabase } from '../../src/data/db'
import { BACKLOG_STOP, lessonParts, newWordsAllowed, recordFinished, saveSettings, getSettings } from '../../src/data/repo'
import { exportJSON, importJSON } from '../../src/data/backup'
import { Rating, State } from '../../src/core/srs'
import type { SItem } from '../../src/core/session'
import { realCatalog } from './helpers'

const cat = realCatalog()
let n = 0
beforeEach(() => {
  useDatabase('anki-' + n++)
})

const done = (id: string, isNew = true): SItem => ({ id, isNew, needed: 0, correct: 3, errors: 0, cooldown: 0, introduced: true, done: true, remind: false, firstCorrect: true, firstMs: 4000, firstType: 'say' })

describe('plafond de nouveaux mots par jour', () => {
  it('règle : le reste du quota, et rien si trop de révisions attendent', () => {
    expect(newWordsAllowed(0, 0, 10)).toBe(10)
    expect(newWordsAllowed(7, 5, 10)).toBe(3)
    expect(newWordsAllowed(12, 0, 10)).toBe(0)
    expect(newWordsAllowed(0, BACKLOG_STOP, 10)).toBe(10)
    expect(newWordsAllowed(0, BACKLOG_STOP + 1, 10)).toBe(0)
  })
  it('10 par défaut, et la leçon n’en propose plus une fois le quota du jour atteint', async () => {
    expect((await getSettings()).newPerDay).toBe(10)
    const at = new Date()
    at.setHours(10, 0, 0, 0)
    const ids = cat.items.filter((i) => i.kind !== 'forme').slice(0, 9).map((i) => i.id)
    for (const id of ids) await recordFinished(done(id), at)
    const later = new Date(at.getTime() + 60_000)
    expect((await lessonParts(cat, later)).parts.fresh.length).toBe(1)
    await recordFinished(done(cat.items.filter((i) => i.kind !== 'forme')[20].id), at)
    expect((await lessonParts(cat, later)).parts.fresh.length).toBe(0)
    await saveSettings({ ...(await getSettings()), newPerDay: 15 })
    expect((await lessonParts(cat, later)).parts.fresh.length).toBe(5)
  })
})

describe('journal des notes FSRS', () => {
  it('chaque mise à jour du planning est notée, et suit la sauvegarde', async () => {
    const id = cat.items[0].id
    await recordFinished(done(id), new Date('2026-12-01T10:00:00'))
    await recordFinished({ ...done(id, false), firstCorrect: false }, new Date('2026-12-02T10:00:00'))
    const logs = await db.reviews.orderBy('at').toArray()
    expect(logs.map((l) => [l.rating, l.state])).toEqual([
      [Rating.Good, State.New],
      [Rating.Again, State.Review],
    ])
    const json = await exportJSON()
    useDatabase('anki-import-' + n++)
    await importJSON(json)
    expect(await db.reviews.count()).toBe(2)
  })
})
