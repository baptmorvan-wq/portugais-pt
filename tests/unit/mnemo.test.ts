import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { useDatabase } from '../../src/data/db'
import { getMnemo, saveMnemo } from '../../src/data/repo'
import { exportJSON, importJSON } from '../../src/data/backup'
import { cleanMnemo, MNEMO_MAX, mnemoRequest } from '../../src/core/mnemonic'
import { realCatalog } from './helpers'

let n = 0
beforeEach(() => {
  useDatabase('mnemo-' + n++)
})

describe('astuce mnémotechnique de Sardi', () => {
  it('garde une seule phrase, sans préambule ni guillemets', () => {
    expect(cleanMnemo('Astuce : « **Janela** : la fenêtre où Jeanne est là. »\n\nAutre idée…')).toBe('**Janela** : la fenêtre où Jeanne est là.')
  })
  it('coupe une réponse trop longue', () => {
    const long = 'Une phrase assez longue pour servir de début raisonnable. ' + 'mot '.repeat(80)
    const t = cleanMnemo(long)
    expect(t.length).toBeLessThanOrEqual(MNEMO_MAX + 1)
    expect(t).toBe('Une phrase assez longue pour servir de début raisonnable.')
  })
  it('donne le mot, le sens, et les astuces à éviter', () => {
    const it = realCatalog().items[0]
    const q = mnemoRequest(it, ['ancienne astuce'])
    expect(q).toContain(it.pt)
    expect(q).toContain(it.fr)
    expect(q).toContain('ancienne astuce')
  })
  it('est gardée sur l’appareil, se souvient des anciennes et passe dans la sauvegarde', async () => {
    await saveMnemo('x', 'un')
    await saveMnemo('x', 'deux')
    expect(await getMnemo('x')).toEqual({ text: 'deux', seen: ['un', 'deux'] })
    const backup = await exportJSON()
    useDatabase('mnemo-restore-' + n++)
    await importJSON(backup)
    expect((await getMnemo('x'))?.text).toBe('deux')
  })
})
