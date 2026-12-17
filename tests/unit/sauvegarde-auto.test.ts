// Sauvegarde automatique (16/12) : copie quotidienne, survie à une réinstallation, restauration.
import 'fake-indexeddb/auto'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { db, useDatabase } from '../../src/data/db'
import { recordAnswer, recordIntro } from '../../src/data/repo'
import {
  autoBackup,
  browserStore,
  dismissRestore,
  keychainStore,
  lastAutoBackup,
  listBackups,
  pack,
  restoreBackup,
  restoreCandidate,
  setBackupStores,
  unpack,
  type KeyValueNative,
} from '../../src/data/autoBackup'
import { backupDue } from '../../src/data/backupFile'

/** Faux trousseau : survit à tout (comme le vrai survit à la suppression de l'app). */
function fakeKeychain() {
  const m = new Map<string, string>()
  const kv: KeyValueNative = {
    write: async ({ key, value }) => void m.set(key, value),
    read: async ({ key }) => ({ value: m.get(key) ?? null }),
    remove: async ({ key }) => void m.delete(key),
  }
  return { m, kv }
}

const DAY = 86400000
let n = 0
let keychain = fakeKeychain()

async function learn(ids: string[], at = new Date(2026, 11, 16, 10)) {
  for (const id of ids) {
    await recordIntro(id, at)
    await recordAnswer(id, 'fr2pt', true, 2000, undefined, at)
    await db.cards.update(id, { learnedAt: at })
  }
}

beforeEach(() => {
  useDatabase('auto-' + n++)
  localStorage.clear()
  keychain = fakeKeychain()
  setBackupStores([keychainStore(keychain.kv), browserStore('snaps-' + n)])
})

afterAll(() => setBackupStores(null))

describe('compression', () => {
  it('aller-retour fidèle', async () => {
    const text = JSON.stringify({ a: 'ação à é ç', n: Array.from({ length: 2000 }, (_, i) => i) })
    const p = await pack(text)
    expect(p.startsWith('gz:')).toBe(true)
    expect(p.length).toBeLessThan(text.length)
    expect(await unpack(p)).toBe(text)
  })
})

describe('copie automatique', () => {
  it('ne copie jamais une app vide (elle écraserait une bonne copie après une réinstallation)', async () => {
    expect(await autoBackup({ force: true })).toBeNull()
    expect(await listBackups()).toEqual([])
  })

  it('copie dans le trousseau et le navigateur, marquée « survit à la suppression »', async () => {
    await learn(['v.por', 'v.ser'])
    const r = await autoBackup({ now: new Date(2026, 11, 16, 12).getTime() })
    expect(r).toMatchObject({ learned: 2, safe: true })
    const list = await listBackups()
    expect(list.map((m) => m.place).sort()).toEqual(['navigateur', 'trousseau', 'trousseau'])
    expect(lastAutoBackup()?.learned).toBe(2)
  })

  it('pas de nouvelle copie si rien n’a changé dans la journée', async () => {
    await learn(['v.por'])
    const t = new Date(2026, 11, 16, 12).getTime()
    expect(await autoBackup({ now: t })).not.toBeNull()
    expect(await autoBackup({ now: t + 30 * 60000 })).toBeNull()
    expect(await autoBackup({ now: t + DAY })).not.toBeNull()
  })

  it('garde une copie « semaine » renouvelée seulement tous les 7 jours', async () => {
    await learn(['v.por'])
    const t = new Date(2026, 11, 1, 12).getTime()
    await autoBackup({ now: t })
    await learn(['v.ser'])
    await autoBackup({ now: t + 3 * DAY })
    let slots = await keychainStore(keychain.kv).list()
    expect(slots.find((s) => s.id === 'semaine')?.learned).toBe(1)
    expect(slots.find((s) => s.id === 'jour')?.learned).toBe(2)
    await autoBackup({ now: t + 8 * DAY, force: true })
    slots = await keychainStore(keychain.kv).list()
    expect(slots.find((s) => s.id === 'semaine')?.learned).toBe(2)
  })

  it('navigateur : 7 jours gardés au plus', async () => {
    await learn(['v.por'])
    const t = new Date(2026, 11, 1, 12).getTime()
    for (let d = 0; d < 10; d++) await autoBackup({ now: t + d * DAY, force: true })
    const web = (await listBackups()).filter((m) => m.place === 'navigateur')
    expect(web).toHaveLength(7)
  })

  it('grosse sauvegarde : découpée en morceaux dans le trousseau et relue entière', async () => {
    await learn(['v.por'])
    const at = new Date(2026, 11, 16, 9)
    // Beaucoup de réponses au contenu varié (peu compressible) pour dépasser un morceau.
    await db.logs.bulkAdd(Array.from({ length: 20000 }, (_, i) => ({ itemId: 'v.por', at, exercise: 'fr2pt', correct: i % 3 > 0, ms: (i * 7919) % 100000, given: Math.random().toString(36) })))
    await autoBackup({ force: true })
    expect([...keychain.m.keys()].filter((k) => k.startsWith('fala.jour.') && !k.endsWith('meta')).length).toBeGreaterThan(1)
    const json = await keychainStore(keychain.kv).read('jour')
    expect(JSON.parse(json!).logs).toHaveLength(20001)
  })
})

describe('réinstallation', () => {
  it('app vide + copie dans le trousseau : Fala propose de tout remettre et le fait', async () => {
    await learn(['v.por', 'v.ser', 'v.ter'])
    await autoBackup({ force: true })
    // L'app est supprimée puis réinstallée : base et réglages locaux perdus, trousseau intact.
    useDatabase('auto-reinstall-' + n)
    localStorage.clear()
    setBackupStores([keychainStore(keychain.kv)])
    const cand = await restoreCandidate()
    expect(cand).toMatchObject({ place: 'trousseau', learned: 3 })
    await restoreBackup(cand!)
    expect(await db.cards.filter((c) => !!c.learnedAt).count()).toBe(3)
    expect(await restoreCandidate()).toBeNull()
  })

  it('« Repartir de zéro » : plus proposé, jusqu’à de nouveaux progrès sauvegardés', async () => {
    await learn(['v.por'])
    await autoBackup({ force: true })
    useDatabase('auto-zero-' + n)
    dismissRestore()
    expect(await restoreCandidate()).toBeNull()
  })

  it('pas de proposition quand l’app a déjà des progrès', async () => {
    await learn(['v.por'])
    await autoBackup({ force: true })
    expect(await restoreCandidate()).toBeNull()
  })
})

describe('rappel hebdomadaire', () => {
  it('inutile tant que la copie du trousseau est récente', async () => {
    await learn(['v.por'])
    await autoBackup({ force: true })
    localStorage.setItem('fala.lastBackup', String(Date.now() - 60 * DAY))
    expect(backupDue(50, Date.now() + 30 * DAY)).toBe(true)
    expect(backupDue(50, Date.now() + 1 * DAY)).toBe(false)
  })
})
