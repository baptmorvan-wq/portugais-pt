import { describe, expect, it, beforeEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { setVerbs, type VerbData } from '../../src/core/verbs'
import { flashPool, flashQuestions, formChoices, heardOtherForm, KEY_CELLS, lessonVerbItems, LESSON_VERBS, saidForm, WHEN_OF, PS, P } from '../../src/core/lessonVerbs'
import { cardIdFor } from '../../src/core/verbDrill'
import { applyGrade, newCardRecord, Rating, type CardRecord } from '../../src/core/srs'
import { mulberry32 } from '../../src/core/rng'
import { createLesson, markExtraDone, markIntroduced, peekStep, answer, withExtras, type SessionState } from '../../src/core/session'
import { quietType } from '../../src/core/exercises'
import { isPaused, pause, resume } from '../../src/platform/pause'

const data: VerbData = JSON.parse(readFileSync('public/data/verbes.json', 'utf-8'))
setVerbs(data)
const V = data.verbs

describe('verbes dans la leçon du jour', () => {
  it('sans aucune carte : une seule forme nouvelle, la première forme clé, posée comme une question', () => {
    const out = lessonVerbItems(data, ['fazer', 'falar', 'ir'], new Map(), mulberry32(1))
    expect(out).toHaveLength(1)
    const [{ item, isNew }] = out
    expect(isNew).toBe(true)
    expect([item.tense, item.person]).toEqual(KEY_CELLS[0])
    expect(item.phrase?.q).toMatch(/\?$/)
    expect(item.phrase?.a?.startsWith('Sim, ')).toBe(true)
    expect(item.phrase?.a).toContain(item.phrase!.ans)
  })

  it('les formes à revoir passent d’abord, jamais plus de LESSON_VERBS questions, sur des verbes différents', () => {
    const now = new Date('2026-12-07T10:00:00Z')
    const past = new Date('2026-11-20T10:00:00Z')
    const cards = new Map<string, CardRecord>()
    for (const inf of ['fazer', 'ir', 'ter']) {
      const { id } = cardIdFor(V[inf], P, 0, data)
      cards.set(id, applyGrade(newCardRecord(id, past), Rating.Good, past))
    }
    const out = lessonVerbItems(data, ['fazer', 'ir', 'ter'], cards, mulberry32(3), now)
    expect(out.length).toBeLessThanOrEqual(LESSON_VERBS)
    expect(out.filter((o) => !o.isNew).length).toBeGreaterThanOrEqual(1)
    expect(new Set(out.map((o) => o.item.inf)).size).toBe(out.length)
    // La forme nouvelle est celle qui suit le présent : le passé (tous temps mélangés, pas de palier).
    const fresh = out.find((o) => o.isNew)
    if (fresh) expect(fresh.item.tense).toBe(PS)
  })

  it('aucun verbe appris : rien', () => {
    expect(lessonVerbItems(data, [], new Map(), mulberry32(1))).toEqual([])
  })

  it('les questions arrivent entre les mots, et toutes avant la fin de la leçon', () => {
    let s: SessionState = createLesson({ due: ['a', 'b', 'c'], practice: [], resume: [], fresh: ['n1', 'n2', 'n3'] }, Date.parse('2026-12-07T10:00:00Z'))
    const verbs = lessonVerbItems(data, ['fazer'], new Map(), mulberry32(1))
    s = withExtras(s, verbs, flashQuestions(data, ['fazer', 'falar'], 4, mulberry32(2)))
    expect(s.extras).toHaveLength(2)
    const seen: string[] = []
    for (let g = 0; g < 300; g++) {
      const st = peekStep(s)
      if (st.kind === 'done') break
      if (st.kind === 'extra') {
        seen.push(`${s.extras![st.index].kind}@${s.step}`)
        s = markExtraDone(s, st.index)
      } else if (st.kind === 'intro') s = markIntroduced(s, st.id)
      else if (st.kind === 'match') s = { ...s, step: s.step + 1, lastMatchStep: s.step + 1 }
      else if (st.kind === 'reminder') s = { ...s, items: s.items.map((i) => (i.id === st.id ? { ...i, remind: false } : i)) }
      else s = answer(s, st.id, true, 1000).state
    }
    expect(peekStep(s).kind).toBe('done')
    expect(seen).toHaveLength(2)
    expect(seen.every((x) => Number(x.split('@')[1]) >= 2)).toBe(true)
  })
})

describe('écoute éclair', () => {
  it('des phrases sans repère, chacune entendable : la même forme ne sert jamais à deux moments', () => {
    const pool = flashPool(data, Object.keys(V))
    expect(pool.length).toBeGreaterThan(500)
    for (const q of pool) {
      expect(q.text).toMatch(/^(Eu|Ele|Nós) /)
      expect(q.text).not.toMatch(/Ontem|Amanhã|Antigamente|Todos os dias|Normalmente/)
      expect(WHEN_OF[q.tense]).toBe(q.when)
    }
    // comemos = présent et passé : écarté ; falámos (passé) ≠ falamos (présent) : gardé.
    expect(pool.some((q) => q.text.startsWith('Nós comemos'))).toBe(false)
    expect(pool.some((q) => q.text.startsWith('Nós falámos'))).toBe(true)
    // « Vou à praia » pourrait être un futur : pas d'écoute sur le présent de ir.
    expect(pool.some((q) => q.inf === 'ir' && q.tense === P)).toBe(false)
  })

  it('les trois moments à part égale, jamais deux fois le même verbe d’affilée', () => {
    const qs = flashQuestions(data, ['fazer', 'falar', 'comer', 'ir', 'ter'], 12, mulberry32(7))
    expect(qs).toHaveLength(12)
    for (const w of ['avant', 'maintenant', 'bientot']) expect(qs.filter((q) => q.when === w)).toHaveLength(4)
    for (let i = 1; i < qs.length; i++) expect(qs[i].inf).not.toBe(qs[i - 1].inf)
  })
})

describe('réponse dite au micro', () => {
  it('reconnaît la forme dans la phrase, sans tenir compte des accents ni du tiret', () => {
    expect(saidForm(['Sim, ontem à noite fiz o jantar'], 'fiz')).toBe(true)
    expect(saidForm(['sim faço o jantar'], 'fiz')).toBe(false)
    expect(saidForm(['Sim, falamos com a vizinha'], 'falámos')).toBe(true)
    expect(saidForm(['sim levanto me às sete'], 'levanto-me')).toBe(true)
    expect(saidForm(['Sim, amanhã vou fazer o jantar.'], 'vou fazer')).toBe(true)
    expect(saidForm(['Sim, amanhã vou o jantar.'], 'vou fazer')).toBe(false)
  })
  it('repère l’autre forme dite pour expliquer l’erreur', () => {
    expect(heardOtherForm(['sim fazemos o jantar'], V.fazer, 'fizemos')).toBe('fazemos')
    expect(heardOtherForm(['sim o jantar'], V.fazer, 'fizemos')).toBeNull()
  })
  it('sans micro : 4 formes du même verbe, dont la bonne', () => {
    const it = lessonVerbItems(data, ['fazer'], new Map(), mulberry32(1))[0].item
    const c = formChoices(it, V.fazer, mulberry32(2))
    expect(c).toHaveLength(4)
    expect(new Set(c).size).toBe(4)
    expect(c).toContain(it.phrase!.ans)
  })
})

describe('Je ne peux pas écouter / parler', () => {
  beforeEach(() => {
    resume('audio')
    resume('mic')
  })
  it('pause 15 minutes puis reprend toute seule', () => {
    const t = Date.now()
    pause('mic', 15 * 60 * 1000, t)
    expect(isPaused('mic', t + 60_000)).toBe(true)
    expect(isPaused('mic', t + 16 * 60_000)).toBe(false)
    expect(isPaused('audio', t + 60_000)).toBe(false)
  })
  it('le même exercice, en version sans son ou sans voix', () => {
    const caps = { audio: true, speech: true, typing: true, voice: true }
    expect(quietType('listen', { ...caps, audio: false })).toBe('pt2fr')
    expect(quietType('say', { ...caps, voice: false })).toBe('type')
    expect(quietType('image', { ...caps, voice: false, typing: false })).toBe('fr2pt')
    expect(quietType('say', caps)).toBe('say')
  })
})
