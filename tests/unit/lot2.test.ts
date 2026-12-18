// Lot 2 du rapport « Comment le cerveau apprend les mots » : échelle de progression des exercices,
// paires en échauffement, prononciation hors mémoire, corrigé de la mauvaise réponse choisie.
import { describe, expect, it } from 'vitest'
import { chooseType, buildExercise } from '../../src/core/exercises'
import { createLesson, peekStep, skipStep, type SItem } from '../../src/core/session'
import { mulberry32 } from '../../src/core/rng'
import { chosenItem } from '../../src/ui/Exercises'
import { realCatalog } from './helpers'

const cat = realCatalog()
const word = cat.items.find((i) => i.kind !== 'forme' && i.cloze && i.ex.pt.split(' ').length >= 4)!
const caps = { audio: true, speech: true, typing: true }
// Par défaut : un mot révisé, après son premier exercice (le premier est toujours un rappel, voir plus bas).
const si = (o: Partial<SItem> = {}): SItem => ({ id: word.id, isNew: false, needed: 2, correct: 1, errors: 0, cooldown: 0, introduced: true, done: false, remind: false, ...o })
const types = (s: SItem, stab: number) => new Set(Array.from({ length: 300 }, (_, k) => chooseType(word, s, stab, caps, mulberry32(k))))

describe('échelle de progression', () => {
  it('pt→fr seulement pour un mot tout neuf', () => {
    expect(chooseType(word, si({ isNew: true, correct: 0 }), 0, caps, mulberry32(1))).toBe('pt2fr')
    for (const stab of [1, 10, 40]) expect(types(si(), stab).has('pt2fr')).toBe(false)
  })
  it('phrase à trou et phrase en ordre : jamais le jour de la découverte', () => {
    const fresh = types(si({ isNew: true, correct: 2 }), 0)
    expect(fresh.has('cloze') || fresh.has('order')).toBe(false)
  })
  it('court terme : écrire et phrase à trou dans la rotation, pas encore la phrase en ordre', () => {
    const weak = types(si(), 2)
    expect(weak.has('type') && weak.has('cloze')).toBe(true)
    expect(weak.has('order')).toBe(false)
    expect(types(si({ hot: true }), 0).has('cloze')).toBe(true)
  })
  it('« Dis-le » reste l’exercice principal des révisions', () => {
    const n = Array.from({ length: 300 }, (_, k) => chooseType(word, si(), 10, caps, mulberry32(k))).filter((t) => t === 'say').length
    expect(n).toBeGreaterThan(80)
  })
})

describe('premier exercice d’un mot à réviser (rapport « Fala face à Anki »)', () => {
  const first = (o: Partial<SItem> = {}) => si({ correct: 0, needed: 1, ...o })
  it('toujours un rappel (dire, écrire, nommer l’image), jamais un QCM : c’est lui qui note FSRS', () => {
    for (const stab of [1, 5, 30]) {
      const seen = types(first(), stab)
      expect([...seen].every((t) => t === 'say' || t === 'type' || t === 'image')).toBe(true)
    }
    expect([...types(first({ hard: true }), 5)].every((t) => t === 'say' || t === 'type' || t === 'image')).toBe(true)
  })
  it('l’entraînement et les mots à chaud gardent la rotation habituelle', () => {
    expect(types(first({ practice: true }), 10).has('fr2pt')).toBe(true)
    expect(types(first({ hot: true }), 0).has('fr2pt')).toBe(true)
  })
})

describe('paires et micro', () => {
  const ids = (p: string, n: number) => Array.from({ length: n }, (_, i) => `${p}${i}`)
  it('paires en échauffement, sur les mots à retravailler, quand il n’y a rien à réviser', () => {
    const s = createLesson({ due: [], practice: ids('p', 5), resume: [], fresh: ids('n', 3) }, 1)
    const st = peekStep(s)
    expect(st.kind).toBe('match')
    if (st.kind === 'match') expect(st.ids.every((id) => id.startsWith('p'))).toBe(true)
  })
  it('le rappel au réveil passe avant tout', () => {
    const s = createLesson({ due: ['w0'], practice: ids('p', 5), resume: [], fresh: ids('n', 3), wake: ['w0'] }, 1)
    expect(peekStep(s)).toEqual({ kind: 'exercise', id: 'w0' })
  })
  it('la prononciation au micro ne compte ni comme réussite ni comme erreur', () => {
    const s = createLesson({ due: ['d0'], practice: [], resume: [], fresh: [] }, 1)
    const n = skipStep(s, 'd0', 'speak')
    const i = n.items.find((x) => x.id === 'd0')!
    expect([i.correct, i.errors, i.done, i.lastEx]).toEqual([0, 0, false, 'speak'])
  })
})

describe('corrigé de la mauvaise réponse', () => {
  it('montre le mot choisi par erreur', () => {
    const ex = buildExercise('fr2pt', word, cat.items, mulberry32(3))
    const wrong = ex.choices!.find((c) => c !== ex.answer)!
    expect(chosenItem(ex, wrong, cat.items)?.pt).toBe(wrong)
    expect(chosenItem(ex, ex.answer, cat.items)).toBeUndefined()
    const ex2 = buildExercise('pt2fr', word, cat.items, mulberry32(3))
    const w2 = ex2.choices!.find((c) => c !== ex2.answer)!
    expect(chosenItem(ex2, w2, cat.items)?.fr).toBe(w2)
  })
})

describe('lot 3 : Nomme l’image et Piège pour francophone', () => {
  const byId = (id: string) => cat.byId.get(id)!
  it('un mot imageable est parfois à nommer depuis l’image', () => {
    const item = byId('b.cadeira')
    const seen = new Set(Array.from({ length: 200 }, (_, k) => chooseType(item, { ...si(), id: item.id }, 10, caps, mulberry32(k))))
    expect(seen.has('image')).toBe(true)
    const ex = buildExercise('image', item, cat.items, mulberry32(1))
    expect(ex.image).toBe('b.cadeira')
  })
  it('un faux ami passe par le piège, avec le faux sens parmi les choix', () => {
    const item = byId('fa.esquisito')
    const seen = new Set(Array.from({ length: 200 }, (_, k) => chooseType(item, { ...si(), id: item.id }, 10, caps, mulberry32(k))))
    expect(seen.has('trap')).toBe(true)
    const ex = buildExercise('trap', item, cat.items, mulberry32(1))
    expect(ex.choices).toContain('Exquis')
    expect(ex.choices).toContain(item.fr)
    expect(ex.choices!.length).toBe(4)
    // Jamais à la toute première rencontre.
    expect(chooseType(item, { ...si({ isNew: true, correct: 0 }), id: item.id }, 0, caps, mulberry32(1))).toBe('pt2fr')
  })
})
