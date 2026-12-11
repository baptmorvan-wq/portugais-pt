import { expect, test } from '@playwright/test'
import { playStep } from './helpers'

// Exercice écrit : « Indice » dévoile une lettre à la fois (jamais le mot entier) ; « Je ne sais pas » montre la réponse.
test('indice progressif puis « Je ne sais pas » à l’exercice écrit', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __FALA_TEST__: boolean; __FALA_FORCE_EX__: string }
    w.__FALA_TEST__ = true
    w.__FALA_FORCE_EX__ = 'type'
  })
  await page.goto('/')
  await page.getByRole('button', { name: /^(Leçon du jour|Encore une leçon)/ }).click()
  const input = page.locator('input[data-answer]')
  let hinted = false
  for (let i = 0; i < 200; i++) {
    if ((await input.count()) && (await input.isEnabled())) {
      const pt = (await input.getAttribute('data-answer'))!
      const hint = page.getByRole('button', { name: /^Indice/ })
      if (!hinted && (await hint.count()) && pt.replace(/[^\p{L}]/gu, '').length >= 6) {
        await hint.click()
        const pattern = page.locator('[data-hint]')
        const first = (await pattern.getAttribute('data-hint'))!
        expect(first).toContain('_')
        await page.screenshot({ path: 'test-results/indice-1.png' })
        // Trouvé avec un indice : moins de pastéis, le mot n'est pas compté comme su.
        await input.fill(pt)
        await page.getByRole('button', { name: 'Vérifier' }).click()
        await expect(page.locator('.sheet.ok').getByRole('heading', { name: 'Trouvé avec un indice' })).toBeVisible()
        await page.screenshot({ path: 'test-results/indice-trouve.png' })
        hinted = true
        await page.getByRole('button', { name: /Continuer/ }).click()
        continue
      }
      if (hinted) {
        await page.getByRole('button', { name: 'Je ne sais pas' }).click()
        const sheet = page.locator('.sheet.ko')
        await expect(sheet.getByRole('heading', { name: 'Il reviendra bientôt' })).toBeVisible()
        await expect(sheet).toContainText(`Bonne réponse : ${pt}`)
        await expect(sheet.getByRole('button', { name: /Erreur de manip/ })).toHaveCount(0)
        await page.screenshot({ path: 'test-results/indice-je-ne-sais-pas.png' })
        return
      }
    }
    await playStep(page)
  }
  throw new Error('Pas d’exercice écrit trouvé')
})
