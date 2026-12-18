import { describe, expect, it } from 'vitest'
import { createEmptyCard } from 'ts-fsrs'
import { createLesson, answer, markIntroduced, markMatchDone, peekStep } from '../../src/core/session'
import {
  hasPhrase,
  parsePhraseSource,
  parsePhraseVerdict,
  PHRASES_PER_SESSION,
  phraseReady,
  phraseSlot,
  sameAsReference,
  unknownWords,
  wordDiff,
} from '../../src/core/phrase'
import { readFileSync } from 'node:fs'
import { makeAnnotator } from '../../src/core/lemmas'
import type { CardRecord } from '../../src/core/srs'
import { realCatalog } from './helpers'

const now = new Date('2026-12-16T10:00:00')
const yesterday = new Date('2026-12-15T10:00:00')
const card = (o: Partial<CardRecord> & { reps?: number } = {}): CardRecord => ({
  id: 'x',
  fsrs: { ...createEmptyCard(yesterday), reps: o.reps ?? 2 },
  introducedAt: yesterday,
  learnedAt: yesterday,
  correct: 3,
  wrong: 0,
  lastCorrect: true,
  ...o,
})

describe('quand un mot passe en phrase à traduire', () => {
  it('jamais un mot appris aujourd’hui, ni sans rappel réussi après la nuit', () => {
    expect(phraseReady(card(), now)).toBe(true)
    expect(phraseReady(card({ learnedAt: now }), now)).toBe(false)
    expect(phraseReady(card({ reps: 1 }), now)).toBe(false)
    expect(phraseReady(card({ lastCorrect: false }), now)).toBe(false)
    expect(phraseReady(card({ easy: true }), now)).toBe(false)
    expect(phraseReady(undefined, now)).toBe(false)
    expect(phraseReady(card({ learnedAt: undefined }), now)).toBe(false)
    expect(phraseReady(card({ reps: 0, known: true }), now)).toBe(true)
  })

  it('la plupart des mots du catalogue ont une phrase utilisable', () => {
    const cat = realCatalog()
    const words = cat.items.filter((i) => i.kind !== 'forme')
    expect(words.filter(hasPhrase).length / words.length).toBeGreaterThan(0.8)
    expect(cat.items.filter((i) => i.kind === 'forme').some(hasPhrase)).toBe(false)
  })

  it('au plus 3 par leçon, jamais au début, espacées, seulement au premier exercice d’un ancien mot', () => {
    const cat = realCatalog()
    const ids = cat.items.filter((i) => i.kind !== 'forme' && hasPhrase(i)).slice(0, 15).map((i) => i.id)
    // Leçon réelle : 5 mots à revoir et 3 nouveaux mots.
    let s = createLesson({ due: ids.slice(0, 5), practice: ids.slice(5, 12), resume: [], fresh: ids.slice(12, 15) }, now.getTime())
    const ready = () => card()
    let count = 0
    const steps: number[] = []
    for (let k = 0; k < 60; k++) {
      const st = peekStep(s)
      if (st.kind === 'done') break
      if (st.kind === 'intro') {
        s = markIntroduced(s, st.id)
        continue
      }
      if (st.kind !== 'exercise') {
        s = markMatchDone(s)
        continue
      }
      const si = s.items.find((i) => i.id === st.id)!
      const item = cat.byId.get(st.id)!
      const isPhrase = phraseSlot(s, si, item, ready(), true, now)
      if (isPhrase) {
        expect(si.correct + si.errors).toBe(0)
        expect(si.isNew).toBe(false)
        count++
        steps.push(s.step)
      }
      const eff = answer(s, st.id, true, 5000, isPhrase ? 'phrase' : 'say')
      s = isPhrase ? { ...eff.state, phrases: [...(s.phrases ?? []), s.step] } : eff.state
    }
    expect(count).toBeGreaterThanOrEqual(2)
    expect(count).toBeLessThanOrEqual(PHRASES_PER_SESSION)
    expect(steps[0]).toBeGreaterThanOrEqual(2)
    for (let k = 1; k < steps.length; k++) expect(steps[k] - steps[k - 1]).toBeGreaterThanOrEqual(3)
  })

  it('pas de phrase pour un mot nouveau, à chaud ou en apprentissage pur', () => {
    const cat = realCatalog()
    const item = cat.items.find((i) => i.kind !== 'forme' && hasPhrase(i))!
    const s = { ...createLesson({ due: [item.id], practice: [], resume: [], fresh: [] }, now.getTime()), step: 5 }
    const si = s.items[0]
    expect(phraseSlot(s, si, item, card(), true, now)).toBe(true)
    expect(phraseSlot(s, { ...si, isNew: true }, item, card(), true, now)).toBe(false)
    expect(phraseSlot(s, { ...si, hot: true }, item, card(), true, now)).toBe(false)
    expect(phraseSlot(s, { ...si, wake: true }, item, card(), true, now)).toBe(false)
    expect(phraseSlot(s, si, item, card(), false, now)).toBe(false)
    expect(phraseSlot({ ...s, mode: 'learn' }, si, item, card(), true, now)).toBe(false)
  })
})

describe('verdict de Sardi sur une traduction', () => {
  it('lit le JSON, même entouré de ```json', () => {
    const v = parsePhraseVerdict(
      '```json\n{"phrase":"partiel","cible":"fausse","bresil":false,"corrige":"Apetece-me um café.","indice":"place du pronom","note":"En portugais, le pronom suit le verbe.","variantes":["Quero um café.","a","b"]}\n```',
    )
    expect(v).toEqual({
      sentence: 'partiel',
      target: 'fausse',
      brazil: false,
      fixed: 'Apetece-me um café.',
      hint: 'place du pronom',
      note: 'En portugais, le pronom suit le verbe.',
      variants: ['Quero um café.', 'a'],
    })
  })
  it('refuse un verdict illisible', () => {
    expect(parsePhraseVerdict('bof')).toBeNull()
    expect(parsePhraseVerdict('{"phrase":"juste","cible":"oui"}')).toBeNull()
  })
  it('lit une phrase inventée par Sardi, pas une copie de l’exemple', () => {
    const cat = realCatalog()
    const item = cat.items.find((i) => hasPhrase(i))!
    expect(parsePhraseSource('{"fr":"Je prends le tram tous les matins.","pt":"Apanho o elétrico todas as manhãs."}', item)).toEqual({
      fr: 'Je prends le tram tous les matins.',
      pt: 'Apanho o elétrico todas as manhãs.',
      fresh: true,
    })
    expect(parsePhraseSource(JSON.stringify({ fr: item.ex.fr, pt: item.ex.pt }), item)).toBeNull()
  })
})

describe('correction minimale', () => {
  it('ne montre que les mots changés', () => {
    expect(wordDiff('Me apetece um café', 'Apetece-me um café')).toEqual([
      { text: 'Me apetece', op: 'del' },
      { text: 'Apetece-me', op: 'add' },
      { text: 'um café', op: 'same' },
    ])
    expect(wordDiff('Eu tenho fome.', 'eu tenho fome')).toEqual([{ text: 'eu tenho fome', op: 'same' }])
  })
  it('identique au modèle aux accents et à la ponctuation près', () => {
    expect(sameAsReference('apetece-me um cafe', 'Apetece-me um café.')).toBe(true)
    expect(sameAsReference('quero um café', 'Apetece-me um café.')).toBe(false)
  })
})

describe('jamais un mot jamais vu à traduire (remarque de Baptiste, 18/12)', () => {
  const ix = JSON.parse(readFileSync('public/data/lemmes.json', 'utf-8'))
  const cat = realCatalog()
  const an = makeAnnotator(ix, cat.byId)
  const pr = cat.byId.get('v.por')!
  it('l’exemple de « pôr » demande casaco et cadeira : refusé tant qu’ils ne sont pas appris', () => {
    const only = (id: string) => id === pr.id
    expect(unknownWords(pr.ex.pt, an, only).map((w) => w.toLowerCase())).toEqual(expect.arrayContaining(['casaco', 'cadeira']))
  })
  it('un mot absent du catalogue ne sera jamais appris : la phrase reste refusée', () => {
    expect(unknownWords(pr.ex.pt, an, () => true).map((w) => w.toLowerCase())).toContain('casaco')
  })
  it('acceptée quand tous ses mots sont appris (petits mots de grammaire et contractions compris)', () => {
    const q = cat.byId.get('v.querer')!
    expect(unknownWords(q.ex.pt, an, () => true)).toEqual([])
    expect(unknownWords('Não quero isso daqui.', an, () => true)).toEqual([])
    expect(unknownWords('Não quero isso daqui.', an, () => false).map((w) => w.toLowerCase())).toEqual(['quero'])
  })
  it('pas de place pour une phrase sans source faite de mots appris', () => {
    const s = createLesson({ due: ['v.por'], practice: [], fresh: [], resume: [] }, now.getTime())
    const si = { ...s.items[0], isNew: false, hot: false, wake: false, known: false, correct: 0, errors: 0 }
    const st = { ...s, step: 10 }
    expect(phraseSlot(st, si, pr, card(), true, now, true)).toBe(true)
    expect(phraseSlot(st, si, pr, card(), true, now, false)).toBe(false)
  })
})
