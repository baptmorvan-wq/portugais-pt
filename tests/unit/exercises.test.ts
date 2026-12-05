import { describe, expect, it } from 'vitest'
import { acceptedAnswers, buildExercise, chooseType, distractors } from '../../src/core/exercises'
import { mulberry32 } from '../../src/core/rng'
import { createLearnSession, markIntroduced } from '../../src/core/session'
import { stripAccents, normalize } from '../../src/core/text'
import { realCatalog } from './helpers'

const cat = realCatalog()
const caps = { audio: true, speech: true, typing: true }
const key = (s: string) => stripAccents(normalize(s))

describe('catalogue', () => {
  it('a des identifiants uniques et des exemples cohérents', () => {
    expect(cat.byId.size).toBe(cat.items.length)
    for (const it of cat.items) {
      expect(it.fr && it.pt && it.ex.pt && it.ex.fr, it.id).toBeTruthy()
      if (it.cloze) expect(it.ex.pt.includes(it.cloze), it.id).toBe(true)
      for (const r of it.requires ?? []) expect(cat.byId.has(r), it.id + ' requiert ' + r).toBe(true)
    }
  })
  it('contient les 20 mots de départ en premier', () => {
    const first = cat.items.slice(0, 20).map((i) => i.pt)
    expect(first).toContain('pôr')
    expect(first).toContain('lembrar-se de')
    expect(first).toContain('não tenho a certeza')
    expect(first).toContain('ter de')
  })
  it('n’utilise pas de formes brésiliennes courantes', () => {
    const br = /\b(ônibus|celular|trem|café da manhã|banheiro|suco|geladeira|tela|carona|você está \w+ndo|estou \w+ndo|cardápio|esporte|time)\b/i
    for (const it of cat.items) expect(br.test(it.ex.pt) || br.test(it.pt), it.id + ' : ' + it.ex.pt).toBe(false)
    for (const d of cat.dialogues) for (const t of d.turns) for (const s of [t.npc.pt, ...t.options.map((o) => o.pt)]) expect(br.test(s), s).toBe(false)
  })
  it('chaque conversation a exactement une bonne réponse par tour', () => {
    for (const d of cat.dialogues) for (const t of d.turns) expect(t.options.filter((o) => o.ok).length, d.id).toBe(1)
  })
})

describe('exercices', () => {
  it('ne propose jamais un synonyme comme mauvaise réponse', () => {
    const z = cat.byId.get('a.zangado')!
    for (let seed = 0; seed < 30; seed++) {
      const d = distractors(z, cat.items, 'pt', 3, mulberry32(seed))
      for (const x of d) expect(['zangado', 'chateado', 'irritado', 'furioso']).not.toContain(key(x))
    }
  })
  it('construit des exercices valides pour tous les mots et tous les types', () => {
    for (const it of cat.items) {
      for (const type of ['pt2fr', 'fr2pt', 'listen', 'cloze', 'conj', 'order', 'speak', 'type'] as const) {
        if ((type === 'cloze' || type === 'conj') && !it.cloze) continue
        if (type === 'conj' && it.kind !== 'forme') continue
        const ex = buildExercise(type, it, cat.items, mulberry32(7), cat.paradigms)
        if (ex.choices) {
          expect(ex.choices).toContain(ex.answer)
          expect(new Set(ex.choices.map(type === 'conj' ? normalize : key)).size, it.id + ' ' + type).toBe(ex.choices.length)
          expect(ex.choices.length, it.id + ' ' + type).toBeGreaterThanOrEqual(3)
        }
        if (ex.tiles) expect([...ex.tiles].sort().join(' ')).toBe(ex.answer.split(' ').sort().join(' '))
      }
    }
    // Test exhaustif (tous les mots × tous les types) : ~3 s en local, parfois plus de 5 s
    // sur les machines de GitHub, d'où un délai plus large que les 5 s par défaut.
  }, 30_000)
  it('accepte la réponse sans article', () => {
    expect(acceptedAnswers(cat.byId.get('n.telemovel')!)).toContain('telemóvel')
  })
  it('commence par une reconnaissance simple pour un mot tout juste découvert', () => {
    let s = createLearnSession(['v.por'], 1)
    s = markIntroduced(s, 'v.por')
    expect(chooseType(cat.byId.get('v.por')!, s.items[0], 0, caps, mulberry32(1))).toBe('pt2fr')
  })
  it('garde la différence d’accent ficamos / ficámos', () => {
    const f = cat.byId.get('f.ficar.perf.ficámos')!
    const ex = buildExercise('conj', f, cat.items, mulberry32(3), cat.paradigms)
    expect(ex.choices).toContain('Ficámos')
    expect(ex.choices).toContain('Ficamos')
  })
  it('utilise la conjugaison pour les formes verbales', () => {
    const f = cat.items.find((i) => i.kind === 'forme')!
    const si = { id: f.id, isNew: false, needed: 1, correct: 0, errors: 0, cooldown: 0, introduced: true, done: false, remind: false }
    const types = new Set(Array.from({ length: 20 }, (_, i) => chooseType(f, si, 10, caps, mulberry32(i))))
    expect(types.has('conj')).toBe(true)
    expect(types.has('order')).toBe(false)
  })
})
