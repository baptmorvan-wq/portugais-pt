import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { useDatabase } from '../../src/data/db'
import { dueIds, getCards, getSettings, getStats, loadSession, nextNewIds, recordAnswer, recordFinished, recordIntro, saveSession, saveSettings, unfinishedIds } from '../../src/data/repo'
import { exportCSV, exportJSON, importCustomCSV, importJSON } from '../../src/data/backup'
import { answer, createLearnSession, createReviewSession, markIntroduced, peekStep } from '../../src/core/session'
import { realCatalog } from './helpers'

const cat = realCatalog()
let n = 0

beforeEach(() => {
  useDatabase('test-' + n++)
})

async function learn(ids: string[], at: Date, wrong = new Set<string>()) {
  let s = createLearnSession(ids, ids.length, at.getTime())
  const missed = new Set<string>()
  for (let g = 0; g < 300; g++) {
    const st = peekStep(s)
    if (st.kind === 'done') break
    if (st.kind === 'intro') {
      await recordIntro(st.id, at)
      s = markIntroduced(s, st.id)
    } else if (st.kind === 'exercise') {
      const ko = wrong.has(st.id) && !missed.has(st.id)
      if (ko) missed.add(st.id)
      await recordAnswer(st.id, 'test', !ko, 2000, undefined, at)
      const eff = answer(s, st.id, !ko, 2000)
      s = eff.state
      if (eff.finished) await recordFinished(eff.finished, at)
    } else s = { ...s, step: s.step + 1, lastMatchStep: s.step + 1, items: s.items.map((i) => ({ ...i, remind: false })) }
  }
  return s
}

describe('sauvegarde et parcours sur plusieurs jours', () => {
  it('scénario du cahier des charges : 5 mots aujourd’hui, révisés le lendemain, les difficiles d’abord', async () => {
    const day1 = new Date('2026-12-02T19:00:00')
    let cards = await getCards()
    const five = nextNewIds(cards, cat, 5)
    expect(five).toEqual(['v.por', 'v.fazer', 'v.querer', 'v.poder', 'v.terde'])
    await learn(five, day1, new Set(['v.querer']))

    cards = await getCards()
    expect([...cards.values()].filter((c) => c.learnedAt).length).toBe(5)
    // Le soir même : rien à réviser.
    expect(dueIds(cards, cat, new Date('2026-12-02T23:00:00'))).toEqual([])
    // Le lendemain : les 5 mots, celui qui a posé problème en premier.
    const due = dueIds(cards, cat, new Date('2026-12-03T09:00:00'))
    expect(due.sort()).toEqual([...five].sort())
    expect(dueIds(cards, cat, new Date('2026-12-03T09:00:00'))[0]).toBe('v.querer')
    // Les nouveaux mots suivants ne reprennent pas ceux déjà appris.
    expect(nextNewIds(cards, cat, 5)).not.toContain('v.por')

    const stats = await getStats(cat, new Date('2026-12-03T09:00:00'))
    expect(stats.learned).toBe(5)
    expect(stats.due).toBe(5)
    expect(stats.streak).toBe(1)
  })

  it('reprend exactement là où on s’est arrêté', async () => {
    let s = createLearnSession(['v.por', 'v.fazer', 'v.querer'], 3)
    s = markIntroduced(s, 'v.por')
    await recordIntro('v.por')
    s = answer(s, 'v.por', true, 1000).state
    await saveSession(s)
    const back = await loadSession()
    expect(back).toEqual(s)
    // Fermeture brutale sans sauvegarder la session : le mot découvert est repris.
    const cards = await getCards()
    expect(unfinishedIds(cards, cat)).toEqual(['v.por'])
    expect(peekStep(createReviewSession([], unfinishedIds(cards, cat)))).toEqual({ kind: 'intro', id: 'v.por' })
  })

  it('sauvegarde « sans limite » (Infinity)', async () => {
    await saveSession(createLearnSession(['a'], Infinity))
    expect((await loadSession())!.target).toBe(Infinity)
  })

  it('enregistre réponses, erreurs et paramètres', async () => {
    await recordAnswer('v.por', 'pt2fr', false, 3000)
    await recordAnswer('v.por', 'fr2pt', true, 2000)
    const c = (await getCards()).get('v.por')!
    expect(c.correct).toBe(1)
    expect(c.wrong).toBe(1)
    await saveSettings({ ...(await getSettings()), sound: false })
    expect((await getSettings()).sound).toBe(false)
  })

  it('les prérequis sont respectés : une forme conjuguée vient après son verbe', async () => {
    const ids = nextNewIds(new Map(), cat, 400)
    for (const id of ids) {
      const it = cat.byId.get(id)!
      for (const r of it.requires ?? []) expect(ids.indexOf(r)).toBeLessThan(ids.indexOf(id))
    }
  })

  it('export / import JSON aller-retour', async () => {
    await learn(['v.por', 'v.fazer'], new Date('2026-12-02T10:00:00'))
    const json = await exportJSON()
    useDatabase('test-import-' + n++)
    expect((await getCards()).size).toBe(0)
    const r = await importJSON(json)
    expect(r.cards).toBe(2)
    const cards = await getCards()
    expect(cards.get('v.por')!.learnedAt).toBeInstanceOf(Date)
    expect(dueIds(cards, cat, new Date('2026-12-03T10:00:00')).length).toBe(2)
    await expect(importJSON('{"x":1}')).rejects.toThrow()
  })

  it('export CSV et import de mots personnels', async () => {
    await learn(['v.por'], new Date('2026-12-02T10:00:00'))
    const csv = await exportCSV(cat)
    expect(csv).toContain('pôr')
    expect(csv.split('\n').length).toBe(2)
    const added = await importCustomCSV('francais;portugais;exemple_pt\nLa cuillère;a colher;Passas-me a colher?\nMettre;pôr;\n', cat)
    expect(added).toBe(1)
  })
})
