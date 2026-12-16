// Sauvegarde automatique (16/12) : copie faite toute seule, données perdues, progrès remis en un geste.
import { expect, test } from '@playwright/test'
import { backHome, playUntilDone } from './helpers'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    ;(window as unknown as { __FALA_TEST__: boolean }).__FALA_TEST__ = true
  })
})

test('copie automatique puis données effacées : « Tes progrès sont retrouvés » remet tout', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: /^Leçon du jour/ }).click()
  await playUntilDone(page)
  await backHome(page)
  const gauges = page.getByLabel('Objectif du jour', { exact: true })
  await expect(gauges).toContainText('5/10')
  await expect(page.getByText('Tes progrès sont retrouvés')).toHaveCount(0)

  // L'app passe en arrière-plan : copie faite toute seule.
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await expect.poll(() => page.evaluate(() => localStorage.getItem('fala.autoBackup.last'))).not.toBeNull()

  await page.getByRole('button', { name: 'Réglages' }).click()
  await expect(page.getByText(/dernière copie aujourd’hui à \d\d:\d\d · \d+ mots/)).toBeVisible()
  await page.getByRole('button', { name: 'Revenir à une copie' }).click()
  await expect(page.getByText('(navigateur)')).toHaveCount(1)
  await page.getByText('Sauvegarde automatique').scrollIntoViewIfNeeded()
  await page.screenshot({ path: 'test-results/sauvegarde-reglages.png' })

  // Perte des données de l'app (seule la copie de sauvegarde reste).
  await page.evaluate(async () => {
    localStorage.clear()
    await new Promise((r) => {
      const req = indexedDB.deleteDatabase('portugais-pt')
      req.onsuccess = req.onerror = req.onblocked = r
    })
  })
  await page.reload()
  const card = page.getByRole('dialog', { name: 'Progrès retrouvés' })
  await expect(card).toBeVisible()
  await expect(card).toContainText(/\d+ mots/)
  await expect(gauges).toContainText('0/10')
  await page.waitForTimeout(1800)
  await page.screenshot({ path: 'test-results/sauvegarde-retrouvee.png' })
  await card.getByRole('button', { name: 'Les remettre' }).click()
  await expect(gauges).toContainText('5/10')
  await expect(page.getByText('Tes progrès sont retrouvés')).toHaveCount(0)
})

test('« Repartir de zéro » : la carte ne revient pas', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: /^Leçon du jour/ }).click()
  await playUntilDone(page)
  await backHome(page)
  await page.getByRole('button', { name: 'Réglages' }).click()
  await expect(page.getByText(/dernière copie aujourd’hui/)).toBeVisible()
  await page.evaluate(async () => {
    localStorage.clear()
    await new Promise((r) => {
      const req = indexedDB.deleteDatabase('portugais-pt')
      req.onsuccess = req.onerror = req.onblocked = r
    })
  })
  await page.reload()
  const card = page.getByRole('dialog', { name: 'Progrès retrouvés' })
  await card.getByRole('button', { name: 'Repartir de zéro' }).click()
  await expect(card).toHaveCount(0)
  await page.reload()
  await page.getByRole('button', { name: /^Leçon du jour/ }).waitFor()
  await expect(page.getByText('Tes progrès sont retrouvés')).toHaveCount(0)
})
