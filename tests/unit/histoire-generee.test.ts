import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { makeAnnotator, type LemmaIndex } from '../../src/core/lemmas'
import { bestDraft, brazilianisms, checkDraft, parseStoryDraft, storyGenRequest, type GenDraft } from '../../src/core/storyGen'
import { verdict } from '../../src/ui/Outside'
import type { Story } from '../../src/core/stories'

const ix: LemmaIndex = JSON.parse(readFileSync('public/data/lemmes.json', 'utf-8'))
const stories: Story[] = JSON.parse(readFileSync('public/data/histoires.json', 'utf-8')).stories
const an = makeAnnotator(ix)
// « Connu » = tous les mots du catalogue présents dans les histoires du livre.
const knownIds = new Set(stories.flatMap((s) => s.sentences.flatMap((x) => x.w.flatMap(([, r]) => (Array.isArray(r) ? r : [])))))
const known = (id: string) => knownIds.has(id)
const fromBook = (st: Story): GenDraft => ({ title: st.title, titleFr: st.titleFr, sentences: st.sentences.map((s) => ({ pt: s.pt, fr: s.fr })) })

describe('histoires écrites par Sardi', () => {
  it('lit la réponse JSON, même entourée de texte', () => {
    const d = parseStoryDraft('Voici :\n```json\n{"title":"O café","titleFr":"Le café","sentences":[{"pt":"Bebo um café.","fr":"Je bois un café."},{"pt":"","fr":"x"}]}\n```')
    expect(d).toEqual({ title: 'O café', titleFr: 'Le café', sentences: [{ pt: 'Bebo um café.', fr: 'Je bois un café.' }] })
    expect(parseStoryDraft('pas de json')).toBeNull()
    expect(parseStoryDraft('{"title":"x","sentences":[]}')).toBeNull()
  })
  it('repère les tournures brésiliennes, sans fausse alerte sur le pt-PT', () => {
    expect(brazilianisms('Você pegou o ônibus?').length).toBeGreaterThan(0)
    expect(brazilianisms('Ela está comendo um sorvete.').length).toBeGreaterThan(0)
    expect(brazilianisms('Me chamo Ana.').length).toBeGreaterThan(0)
    expect(brazilianisms('Ela está a comer um gelado no autocarro. Chamo-me Ana, tenho de ir. Quando estamos juntos, fazemos o jantar.')).toEqual([])
    // Aucune histoire du livre (pt-PT relu) n'est signalée.
    for (const st of stories) expect(brazilianisms(st.sentences.map((s) => s.pt).join(' ')), st.id).toEqual([])
  })
  it('accepte une histoire du livre et refuse une histoire trop difficile ou brésilienne', () => {
    const ok = checkDraft(fromBook(stories[0]), an, known, 'g1')
    expect(ok.ok).toBe(true)
    expect(ok.ratio).toBeGreaterThanOrEqual(0.95)
    expect(ok.story.sentences[0].w.length).toBeGreaterThan(0)
    const hard = checkDraft({ ...fromBook(stories[0]), sentences: fromBook(stories[0]).sentences.map((s) => ({ ...s, pt: s.pt.replace(/\.$/, ' xilofone zarabatana.') })) }, an, known, 'g2')
    expect(hard.ok).toBe(false)
    const br = checkDraft({ ...fromBook(stories[0]), sentences: [...fromBook(stories[0]).sentences, { pt: 'Você quer um café?', fr: 'Tu veux un café ?' }] }, an, known, 'g3')
    expect(br.ok).toBe(false)
    expect(br.brazil.length).toBeGreaterThan(0)
    expect(bestDraft([hard, br, ok])).toBe(ok)
    expect(bestDraft([hard, br])).toBeNull()
  })
  it('la demande liste les mots connus, les cibles et les titres à éviter', () => {
    const r = storyGenRequest(['casa', 'comer'], ['feira'], ['Le marché'])
    expect(r).toContain('casa')
    expect(r).toContain('feira')
    expect(r).toContain('Le marché')
  })
  it('verdict d’un podcast selon les mots connus', () => {
    expect(verdict(0.99)).toMatch(/^Facile/)
    expect(verdict(0.96)).toMatch(/^Bon niveau/)
    expect(verdict(0.92)).toMatch(/^Possible/)
    expect(verdict(0.5)).toMatch(/^Difficile/)
  })
})
