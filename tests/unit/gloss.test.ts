import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { glossOf, setGlossary, splitWords } from '../../src/core/gloss'

describe('glossaire', () => {
  it('découpe et traduit chaque mot des exemples', () => {
    setGlossary(JSON.parse(readFileSync('public/data/glossaire.json', 'utf-8')))
    const v = JSON.parse(readFileSync('public/data/vocabulaire.json', 'utf-8')).items
    const c = JSON.parse(readFileSync('public/data/conjugaisons.json', 'utf-8')).items
    const d = JSON.parse(readFileSync('public/data/dialogues.json', 'utf-8')).dialogues
    const texts: string[] = [...v, ...c].map((i: { ex: { pt: string } }) => i.ex.pt)
    for (const x of d) for (const t of x.turns) texts.push(t.npc.pt, ...t.options.map((o: { pt: string }) => o.pt))
    const missing = new Set<string>()
    for (const s of texts) for (const p of splitWords(s)) if (p.word && !glossOf(p.t)) missing.add(p.t)
    expect([...missing]).toEqual([])
    expect(glossOf('Põe')).toBe('mets')
    expect(splitWords('Olá, tudo bem?').filter((p) => p.word).map((p) => p.t)).toEqual(['Olá', 'tudo', 'bem'])
  })
})

const vdTenses = (): string[] => JSON.parse(readFileSync('public/data/verbes.json', 'utf-8')).tenses

describe('mot touché dans les phrases de verbes', () => {
  it('chaque mot a une vraie traduction, formes conjuguées comprises', async () => {
    const { findVerbs, setVerbs, verbGloss } = await import('../../src/core/verbs')
    setGlossary(JSON.parse(readFileSync('public/data/glossaire.json', 'utf-8')))
    const vd = JSON.parse(readFileSync('public/data/verbes.json', 'utf-8'))
    setVerbs(vd)
    const texts: string[] = []
    for (const v of Object.values(vd.verbs) as { phrases?: Record<string, ({ pt: string; bare?: string; q?: string; a?: string } | null)[]>; more?: Record<string, ({ pt: string; bare?: string; q?: string; a?: string } | null)[][]> }[]) {
      const all = [...Object.values(v.phrases ?? {}).flat(), ...Object.values(v.more ?? {}).flat(2)]
      for (const p of all) if (p) texts.push(p.pt, ...[p.bare, p.q, p.a].filter((x): x is string => !!x))
    }
    expect(texts.length).toBeGreaterThan(1000)
    const tr = (w: string) => glossOf(w) ?? (findVerbs(w)[0] ? verbGloss(findVerbs(w)[0]) : null)
    const missing = new Set<string>()
    for (const s of texts) for (const p of splitWords(s)) if (p.word && !tr(p.t)?.trim()) missing.add(p.t)
    expect([...missing]).toEqual([])
    expect(tr('levei')).toBe("j'ai emporté / j'ai emmené")
    expect(tr('levar')).toBe('emporter')
    expect(tr('levantámo-nos')).toBe('nous nous sommes levés')
  })

  it('chaque forme des tables a sa traduction française', async () => {
    // Pas d'équivalent français (« je pleus ») : le sens de l'infinitif s'affiche.
    const SANS_FR = new Set(['poder Impératif', ...vdTenses().map((t) => `chover ${t}`)])
    const vd = JSON.parse(readFileSync('public/data/verbes.json', 'utf-8'))
    const missing: string[] = []
    for (const v of Object.values(vd.verbs) as { inf: string; tenses: Record<string, string[]>; frForms: Record<string, (string | null)[]> }[])
      for (const [t, forms] of Object.entries(v.tenses))
        forms.forEach((f, p) => f && !v.frForms[t]?.[p] && !SANS_FR.has(`${v.inf} ${t}`) && missing.push(`${v.inf} ${t} ${p} ${f}`))
    expect(missing).toEqual([])
  })
})
