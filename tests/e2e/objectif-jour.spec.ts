import { expect, test } from '@playwright/test'
import { backHome, playUntilDone } from './helpers'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    ;(window as unknown as { __FALA_TEST__: boolean }).__FALA_TEST__ = true
  })
})

test('« Je connais déjà » puis objectif du jour en trois jauges', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-07T10:00:00') })
  await page.goto('/')
  const gauges = page.getByLabel('Objectif du jour', { exact: true })
  await expect(gauges).toContainText('Révisions')
  await expect(gauges).toContainText('0/10')

  await page.getByRole('button', { name: /^Leçon du jour/ }).click()
  await expect(page.getByText('Touche ceux que tu connais déjà.')).toBeVisible()
  const first = page.locator('.triage-item').first()
  const pt = (await first.locator('b').textContent())!.trim()
  await first.click()
  await expect(first).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'Vérifier 1 mot et continuer' }).click()

  // Le mot coché est vérifié par un rappel de mémoire.
  await expect(page.getByText('Déjà connu ?')).toBeVisible()
  await expect(page.getByText('Comment dit-on en portugais ?')).toBeVisible()
  await page.getByRole('button', { name: 'Voir la réponse' }).click()
  await expect(page.getByText(pt, { exact: true }).first()).toBeVisible()
  await page.screenshot({ path: 'test-results/objectif-rappel.png' })

  await playUntilDone(page)
  await backHome(page)
  // 5 nouveaux mots appris (premier jour) ; le mot déjà connu ne compte pas dans le plafond.
  await expect(gauges).toContainText('5/10')
  await page.screenshot({ path: 'test-results/objectif-accueil.png' })
})

test('plafond atteint : la journée est finie, les leçons suivantes sont de l’entraînement', async ({ page }) => {
  // Plusieurs leçons, dont la manche de conjugaison de la première leçon du jour : plus long.
  test.slow()
  await page.clock.install({ time: new Date('2026-12-07T10:00:00') })
  await page.goto('/')
  for (let i = 0; i < 6; i++) {
    const done = page.locator('.ring.full')
    if (await done.count()) break
    await page.getByRole('button', { name: /^(Leçon du jour|Encore une leçon)/ }).click()
    await playUntilDone(page)
    await backHome(page)
  }
  await expect(page.locator('.ring.full')).toBeVisible()
  await expect(page.getByLabel('Objectif du jour', { exact: true })).toContainText('10/10')
  // Plus de nouveaux mots : de l'entraînement, ou (une leçon sur deux) un verbe à apprendre (19/12).
  await expect(page.getByRole('button', { name: /^Encore une leçon/ })).toContainText(/entraînement|révisions|Objectif : \S+ (au|à l)/)
  await expect(page.getByRole('button', { name: /^Encore une leçon/ })).not.toContainText('nouveau')
  await page.screenshot({ path: 'test-results/objectif-fini.png' })
})
