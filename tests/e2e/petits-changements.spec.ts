import { expect, test } from '@playwright/test'
import { playStep } from './helpers'

// Écrire : les caractères spéciaux sont rangés derrière un bouton.
test('les caractères spéciaux s’ouvrent avec un bouton', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __FALA_TEST__: boolean; __FALA_FORCE_EX__: string }
    w.__FALA_TEST__ = true
    w.__FALA_FORCE_EX__ = 'type'
  })
  await page.goto('/')
  await page.getByRole('button', { name: /^(Leçon du jour|Encore une leçon)/ }).click()
  const input = page.locator('input[data-answer]')
  const ready = async () => (await input.count()) > 0 && (await input.isEnabled({ timeout: 500 }).catch(() => false))
  for (let i = 0; i < 40 && !(await ready()); i++) await playStep(page)
  await expect(input).toBeVisible()
  await expect(page.locator('.accent-keys')).toHaveCount(0)
  await page.getByRole('button', { name: /Caractères spéciaux/ }).click()
  await page.locator('.accent-keys button', { hasText: /^ã$/ }).click()
  await expect(input).toHaveValue('ã')
})

// Toucher un verbe d'une phrase : toute la conjugaison s'affiche.
test('toucher un verbe montre toute sa conjugaison', async ({ page }) => {
  await page.addInitScript(() => {
    ;(window as unknown as { __FALA_TEST__: boolean }).__FALA_TEST__ = true
  })
  await page.goto('/')
  await page.getByRole('button', { name: 'Mots', exact: true }).click()
  await page.getByRole('combobox', { name: 'Thème' }).selectOption({ label: 'verbes essentiels (78)' })
  const rows = page.locator('main button.word-row')
  let found = false
  for (let r = 0; r < 12 && !found; r++) {
    await rows.nth(r).click()
    const words = page.locator('.gw')
    const n = await words.count()
    for (let i = 0; i < n && !found; i++) {
      await words.nth(i).click()
      const btn = page.getByRole('button', { name: /Toute la conjugaison de/ })
      if (await btn.isVisible().catch(() => false)) {
        await btn.click()
        await expect(page.locator('.gloss-table')).toContainText(/eu/)
        await expect(page.getByRole('button', { name: 'Cacher la conjugaison' })).toBeVisible()
        found = true
      }
    }
    if (!found) await rows.nth(r).click()
  }
  expect(found).toBe(true)
})
