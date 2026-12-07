// « Erreur de manip ? Ne pas compter » et rappel de sauvegarde hebdomadaire (07/12).
import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { db, useDatabase } from '../../src/data/db'
import { dayKey, getCards, getDifficulties, recordAnswer, recordIntro, undoAnswer } from '../../src/data/repo'
import { backupDue, BACKUP_EVERY_DAYS } from '../../src/data/backupFile'

let n = 0
beforeEach(() => {
  useDatabase('annuler-' + n++)
  localStorage.clear()
})

describe('effacer une erreur', () => {
  it('la réponse disparaît du journal, du mot et du jour', async () => {
    const at = new Date(2026, 11, 7, 10)
    await recordIntro('v.por', at)
    await recordAnswer('v.por', 'fr2pt', true, 2000, undefined, at)
    const before = (await getCards()).get('v.por')!
    const u = await recordAnswer('v.por', 'speak', false, 3000, 'pôr', at)
    await undoAnswer(u)
    const after = (await getCards()).get('v.por')!
    expect(after.wrong).toBe(0)
    expect(after.lastCorrect).toBe(true)
    expect(after).toEqual(before)
    expect(await db.logs.where('itemId').equals('v.por').count()).toBe(1)
    expect((await db.days.get(dayKey(at)))!.wrong).toBe(0)
  })
  it('trois erreurs effacées ne rendent pas le mot difficile', async () => {
    const at = new Date(2026, 11, 7, 10)
    for (let i = 0; i < 3; i++) await undoAnswer(await recordAnswer('v.por', 'speak', false, 3000, undefined, at))
    expect((await getDifficulties()).get('v.por')?.hard ?? false).toBe(false)
  })
})

describe('rappel de sauvegarde', () => {
  const day = 86400000
  it('pas avant 10 mots appris, puis tous les 7 jours', () => {
    const t = Date.UTC(2026, 11, 7)
    expect(backupDue(3, t)).toBe(false)
    // Première fois : on laisse un jour avant de rappeler.
    expect(backupDue(20, t)).toBe(false)
    expect(backupDue(20, t + day)).toBe(true)
    localStorage.setItem('fala.lastBackup', String(t))
    expect(backupDue(20, t + (BACKUP_EVERY_DAYS - 1) * day)).toBe(false)
    expect(backupDue(20, t + BACKUP_EVERY_DAYS * day)).toBe(true)
  })
})
