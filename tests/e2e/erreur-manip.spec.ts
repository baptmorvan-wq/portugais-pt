import { expect, test } from '@playwright/test'
import { playStep } from './helpers'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    ;(window as unknown as { __FALA_TEST__: boolean }).__FALA_TEST__ = true
  })
})

test('« Erreur de manip ? Ne pas compter » efface la réponse fausse', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => indexedDB.databases().then((dbs) => Promise.all(dbs.map((d) => indexedDB.deleteDatabase(d.name!)))))
  await page.goto('/')
  await page.getByRole('button', { name: /Leçon du jour/ }).click()
  // Fiche du premier mot, puis son premier exercice (QCM) : on se trompe exprès.
  for (let i = 0; i < 10 && !(await page.locator('[data-correct="true"]').count()); i++) await playStep(page)
  await playStep(page, { wrong: true })
  const undo = page.getByRole('button', { name: 'Erreur de manip ? Ne pas compter' })
  await expect(undo).toBeVisible()
  const wrongBefore = await page.evaluate(() => new Promise<number>((res) => {
    const r = indexedDB.open('portugais-pt')
    r.onsuccess = () => {
      const q = r.result.transaction('logs').objectStore('logs').getAll()
      q.onsuccess = () => res((q.result as { correct: boolean }[]).filter((l) => !l.correct).length)
    }
  }))
  expect(wrongBefore).toBe(1)
  await undo.click()
  await expect(page.getByRole('button', { name: 'Pas compté' })).toBeVisible()
  await page.screenshot({ path: 'test-results/erreur-manip.png' })
  const wrongAfter = await page.evaluate(() => new Promise<number>((res) => {
    const r = indexedDB.open('portugais-pt')
    r.onsuccess = () => {
      const q = r.result.transaction('logs').objectStore('logs').getAll()
      q.onsuccess = () => res((q.result as { correct: boolean }[]).filter((l) => !l.correct).length)
    }
  }))
  expect(wrongAfter).toBe(0)
  // La séance continue normalement.
  await page.locator('.sheet').getByRole('button', { name: 'Continuer' }).click()
  await expect(page.locator('.sheet')).toHaveCount(0)
})
