import { expect, test } from '@playwright/test'
import { playStep } from './helpers'

// Exercice écrit : un mot proche du sens (ex. ótimo pour fixe) compte « presque », avec le mot attendu.
test('un mot proche du sens compte « presque » et rappelle le mot attendu', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __FALA_TEST__: boolean; __FALA_FORCE_EX__: string }
    w.__FALA_TEST__ = true
    w.__FALA_FORCE_EX__ = 'type'
  })
  await page.goto('/')
  const near = new Map<string, string[]>(
    await page.evaluate(async () => {
      const r = await fetch('./data/vocabulaire.json').then((x) => x.json())
      return r.items.filter((i: { near?: string[] }) => i.near?.length).map((i: { pt: string; near: string[] }) => [i.pt, i.near])
    }),
  )
  await page.getByRole('button', { name: /^(Leçon du jour|Encore une leçon)/ }).click()
  const input = page.locator('input[data-answer]')
  for (let i = 0; i < 200; i++) {
    if ((await input.count()) && (await input.isEnabled())) {
      const pt = (await input.getAttribute('data-answer'))!
      const list = near.get(pt)
      if (list) {
        // Tapé sans accents, comme sur un clavier français.
        await input.fill(list[0].normalize('NFD').replace(/[̀-ͯ]/g, ''))
        await page.getByRole('button', { name: 'Vérifier' }).click()
        const sheet = page.locator('.sheet.ok')
        await expect(sheet.getByRole('heading', { name: 'Presque !' })).toBeVisible()
        await expect(sheet).toContainText(`On dit plutôt ${pt}`)
        await expect(sheet).toContainText(`Tu as écrit : ${list[0]}`)
        await page.screenshot({ path: 'test-results/reponse-proche.png' })
        return
      }
    }
    await playStep(page)
  }
  throw new Error('Aucun exercice écrit avec un mot proche')
})
