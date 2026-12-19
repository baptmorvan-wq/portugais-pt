import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { setVerbs, type VerbData } from '../../src/core/verbs'
import { REVIEW_HEAVY, allPairs, goalChoices, nextVerbPair, pairCells, pairForms, pairState, pickGoal, practiceCells, recitePairs, type GoalOptions } from '../../src/core/verbGoal'
import { lessonVerbItems, goalQuestions } from '../../src/core/lessonVerbs'
import { createLesson, withExtras, peekStep } from '../../src/core/session'
import { newCardRecord, type CardRecord } from '../../src/core/srs'
import { mulberry32 } from '../../src/core/rng'

// 19/12 : chaque leçon a un objectif ; un verbe est appris avant d'être pratiqué.
const data: VerbData = JSON.parse(readFileSync('public/data/verbes.json', 'utf-8'))
setVerbs(data)
const P = 'Présent'
const PS = 'Passé (pretérito perfeito)'
const FP = 'Futur proche (ir + infinitif)'
const yesterday = new Date(Date.now() - 864e5)
const day = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const card = (id: string, introducedAt: Date, okDays: string[]): CardRecord => ({ ...newCardRecord(id, introducedAt), correct: okDays.length, lastCorrect: true, okDays })
const map = (rs: CardRecord[]) => new Map(rs.map((r) => [r.id, r]))

describe('leçons à objectif', () => {
  it('ordre : présent de tous les verbes connus, puis passé, futur proche, imparfait', () => {
    const pairs = allPairs(data, ['fazer', 'falar'])
    expect(pairs.slice(0, 2).map((p) => p.tense)).toEqual([P, P])
    expect(pairs[2].tense).toBe(PS)
    expect(pairs.some((p) => p.tense === FP)).toBe(true)
    expect(pairForms(data, data.verbs.fazer, FP)?.[0]).toBe('vou fazer')
  })
  it('apprendre fazer au présent : appris le jour même, prêt après la récitation du lendemain', () => {
    const pair = { inf: 'fazer', tense: P }
    expect(nextVerbPair(data, ['fazer'], new Map())).toEqual(pair)
    const learnedToday = map(pairCells(data, pair).map((id) => card(id, new Date(), [day(new Date())])))
    expect(pairState(data, pair, learnedToday)).toBe('appris')
    expect(recitePairs(data, ['fazer'], learnedToday)).toEqual([]) // pas avant une nuit
    expect(nextVerbPair(data, ['fazer'], learnedToday)).toEqual({ inf: 'fazer', tense: PS })
    const learnedYesterday = map(pairCells(data, pair).map((id) => card(id, yesterday, [day(yesterday)])))
    expect(recitePairs(data, ['fazer'], learnedYesterday)).toEqual([pair])
    const recited = map(pairCells(data, pair).map((id) => card(id, yesterday, [day(yesterday), day(new Date())])))
    expect(pairState(data, pair, recited)).toBe('pret')
    expect(recitePairs(data, ['fazer'], recited)).toEqual([])
  })
  it('aucune question sur une forme pas apprise : seulement des formes récitées et à revoir', () => {
    const rng = mulberry32(3)
    expect(lessonVerbItems(data, ['fazer', 'ir'], new Map(), rng, new Date(), new Set())).toEqual([])
    const ps = { inf: 'fazer', tense: PS }
    const old = new Date(Date.now() - 10 * 864e5)
    const due = pairCells(data, ps).map((id) => ({ ...card(id, old, [day(old), day(yesterday)]), learnedAt: old, fsrs: { ...newCardRecord(id, old).fsrs, due: old } }))
    const cards = map(due)
    const allowed = practiceCells(data, ['fazer'], cards)
    const qs = lessonVerbItems(data, ['fazer'], cards, rng, new Date(), allowed)
    expect(qs.length).toBe(1)
    expect(allowed.has(qs[0].item.cardId)).toBe(true)
  })
  it('rotation : verbe, mots (ou révision au plafond), verbe… ; mots si aucun verbe à apprendre', () => {
    const v = { inf: 'fazer', tense: P }
    const o = (verb: typeof v | null, newWords: number, extra: Partial<GoalOptions> = {}): GoalOptions => ({ verb, newWords, due: 3, listen: false, ...extra })
    expect(pickGoal(0, o(v, 5))).toEqual({ kind: 'verb', ...v })
    expect(pickGoal(1, o(v, 5))).toEqual({ kind: 'words', n: 4 })
    expect(pickGoal(0, o(null, 5))).toEqual({ kind: 'words', n: 4 })
    expect(pickGoal(1, o(v, 0))).toEqual({ kind: 'review' })
    expect(pickGoal(2, o(v, 0))).toEqual({ kind: 'verb', ...v })
    expect(pickGoal(1, o(null, 0))).toEqual({ kind: 'review' })
  })
  it('écoute une fois par jour (4e tour), révision si beaucoup de retard, « Changer » respecté', () => {
    const v = { inf: 'fazer', tense: P }
    const base: GoalOptions = { verb: v, newWords: 5, due: 3, listen: true }
    expect(pickGoal(3, base)).toEqual({ kind: 'listen' })
    expect(pickGoal(1, base)).toEqual({ kind: 'words', n: 4 })
    expect(pickGoal(3, { ...base, listen: false })).toEqual({ kind: 'words', n: 4 })
    expect(pickGoal(1, { ...base, newWords: 0 })).toEqual({ kind: 'listen' })
    expect(pickGoal(0, { ...base, due: REVIEW_HEAVY })).toEqual({ kind: 'review' })
    expect(pickGoal(0, base, 'listen')).toEqual({ kind: 'listen' })
    expect(pickGoal(0, base, 'review')).toEqual({ kind: 'review' })
    // Un choix plus possible (plus de verbe à apprendre) : la rotation reprend.
    expect(pickGoal(1, { ...base, verb: null }, 'verb')).toEqual({ kind: 'words', n: 4 })
    expect(goalChoices(base).map((g) => g.kind)).toEqual(['verb', 'words', 'review', 'listen'])
    expect(goalChoices({ ...base, verb: null, newWords: 0, listen: false }).map((g) => g.kind)).toEqual(['review'])
  })
  it('leçon Écoute : l’oreille avant l’histoire', () => {
    const parts = { due: ['a', 'b', 'c', 'd'], practice: [], fresh: [], resume: [] }
    const s0 = createLesson(parts, Date.now(), new Set(), 0, undefined, 0)
    const ear = [{} as never]
    const listen = { qs: [{ pt: 'x', fr: 'y', choices: ['y'] }], title: 't', storyId: 's' }
    const s = withExtras(s0, [], null, ear, { listen })
    const kinds = (s.extras ?? []).map((e) => e.kind)
    expect(kinds).toEqual(['ear', 'listen'])
    expect(s.extras![1].at - s.extras![0].at).toBeGreaterThanOrEqual(3)
  })
  it('leçon Verbe : la récitation puis l’apprentissage passent en premier, les questions après', () => {
    const parts = { due: ['a', 'b', 'c'], practice: [], fresh: ['n1', 'n2'], resume: [] }
    let s = createLesson(parts, Date.now(), new Set(), 5, undefined, 0)
    expect(s.pending).toEqual([])
    const qs = goalQuestions(data, 'fazer', PS, 3, mulberry32(1))
    expect(qs.length).toBeGreaterThan(0)
    s = withExtras(s, qs.map((item) => ({ item, isNew: false })), null, null, { learn: { pair: { inf: 'fazer', tense: PS } }, recite: [{ inf: 'falar', tense: P }] })
    expect(s.extras!.map((e) => e.kind).slice(0, 2)).toEqual(['recite', 'learn'])
    expect(peekStep(s)).toEqual({ kind: 'extra', index: 0 })
    const verbAt = s.extras!.filter((e) => e.kind === 'verb').map((e) => e.at)
    expect(Math.min(...verbAt)).toBeGreaterThanOrEqual(3)
  })
})
