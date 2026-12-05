import { expect, test } from '@playwright/test'
import { bigNumber, playStep, playUntilDone, startLesson } from './helpers'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    ;(window as unknown as { __FALA_TEST__: boolean }).__FALA_TEST__ = true
  })
})

test('parcours complet : apprendre 5 mots, recharger, réviser le lendemain', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-02T19:00:00') })
  await page.goto('/')
  expect(await bigNumber(page)).toBe(0)

  // Premier mot : fiche découverte avant toute question.
  await startLesson(page)
  await expect(page.getByText('Nouveau mot')).toBeVisible()
  await expect(page.getByText('Oui', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: /Écouter lentement/ }).first()).toBeVisible()

  const kinds = await playUntilDone(page, 400, 2)
  expect(kinds.filter((k) => k === 'intro').length).toBeGreaterThanOrEqual(5)
  await expect(page.getByText(/5 nouveau\(x\) mot\(s\) appris/)).toBeVisible()
  await page.getByRole('button', { name: 'Retour à l’accueil' }).click()
  expect(await bigNumber(page)).toBe(5)

  // Fermeture de l'app : la progression est conservée.
  await page.reload()
  expect(await bigNumber(page)).toBe(5)
  await expect(page.getByRole('button', { name: /Réviser/ })).toHaveCount(0)

  // Le lendemain : l'app propose d'abord les révisions.
  await page.clock.setFixedTime(new Date('2026-12-03T09:00:00'))
  await page.reload()
  await expect(page.getByRole('button', { name: 'Réviser 5 mots' })).toBeVisible()
  await expect(page.locator('.streak')).toContainText('1')
  await page.getByRole('button', { name: 'Réviser 5 mots' }).click()
  await playUntilDone(page)
  await expect(page.getByRole('heading', { name: 'Révisions terminées !' })).toBeVisible()
  // Puis elle propose de continuer avec de nouveaux mots.
  await page.getByRole('button', { name: '5 mots' }).click()
  await expect(page.getByText('Nouveau mot')).toBeVisible()
})

test('quitter en pleine session puis reprendre', async ({ page }) => {
  await page.goto('/')
  await startLesson(page)
  for (let i = 0; i < 6; i++) await playStep(page)
  await page.getByRole('button', { name: /Quitter la session/ }).click()
  await page.reload()
  await expect(page.locator('.stop-bubble')).toHaveText('Reprendre')
  await page.locator('.stop.current').click()
  await page.getByRole('button', { name: 'Reprendre ma séance en cours' }).click()
  await expect(page.locator('.progress')).toBeVisible()
})

test('une mauvaise réponse est signalée et la bonne réponse affichée', async ({ page }) => {
  await page.goto('/')
  await startLesson(page)
  await page.getByRole('button', { name: 'J’ai compris' }).click()
  await page.locator('.choices .choice:not([data-correct])').first().click()
  await expect(page.locator('.sheet.ko')).toBeVisible()
  await expect(page.locator('.sheet.ko')).toContainText('Bonne réponse')
  await expect(page.locator('.choice.right')).toHaveCount(1)
})

test('réglages conservés et export de sauvegarde', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Réglages', exact: true }).click()
  const sound = page.getByRole('switch', { name: 'Sons' })
  await expect(sound).toHaveAttribute('aria-checked', 'true')
  await sound.click()
  await expect(sound).toHaveAttribute('aria-checked', 'false')
  await page.waitForTimeout(300)
  await page.reload()
  await page.getByRole('button', { name: 'Réglages', exact: true }).click()
  await expect(page.getByRole('switch', { name: 'Sons' })).toHaveAttribute('aria-checked', 'false')
  const dl = page.waitForEvent('download')
  await page.getByRole('button', { name: /Exporter une sauvegarde/ }).click()
  const file = await dl
  expect(file.suggestedFilename()).toMatch(/fala-sauvegarde-.*\.json/)
})

test('conversation : choisir les réponses jusqu’au bout', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Parler', exact: true }).click()
  await page.getByRole('button', { name: /Un café avec un ami/ }).click()
  await expect(page.getByText('Olá! Então, tudo bem?')).toBeVisible()
  await page.getByRole('button', { name: /Tudo, e contigo/ }).click()
  await expect(page.locator('.choice.right')).toBeVisible()
  await page.getByRole('button', { name: 'Continuer' }).click()
  await expect(page.getByText('Queres tomar alguma coisa?')).toBeVisible()
})

test('liste de vocabulaire et recherche', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Mots', exact: true }).click()
  await page.getByRole('searchbox').fill('zangad')
  await expect(page.locator('.word-row')).toHaveCount(2)
  await page.locator('.word-row').first().click()
  await expect(page.getByText(/Aussi accepté : chateado/)).toBeVisible()
})

test('leçons d’entraînement à volonté après avoir appris ses mots', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-02T19:00:00') })
  await page.goto('/')
  // Pas de leçon possible tant qu'aucun mot n'est appris.
  await expect(page.getByRole('button', { name: /Lancer une leçon/ })).toHaveCount(0)
  await startLesson(page)
  await playUntilDone(page)
  await page.getByRole('button', { name: 'Retour à l’accueil' }).click()

  // Plus rien à réviser ce soir, mais on peut lancer une leçon.
  await expect(page.getByRole('button', { name: /Réviser/ })).toHaveCount(0)
  await page.getByRole('button', { name: /Lancer une leçon/ }).click()
  await expect(page.locator('.progress')).toBeVisible()
  await playUntilDone(page)
  await expect(page.getByRole('heading', { name: 'Leçon terminée !' })).toBeVisible()
  await expect(page.getByText(/5 mots retravaillés · 1re leçon du jour/)).toBeVisible()

  // Et une autre, tout de suite.
  await page.getByRole('button', { name: 'Encore une leçon' }).click()
  await expect(page.locator('.progress')).toBeVisible()
  await playUntilDone(page)
  await expect(page.getByText(/2e leçon du jour/)).toBeVisible()
  await page.getByRole('button', { name: 'Retour à l’accueil' }).click()
  await expect(page.locator('.lesson-count')).toContainText('2')

  // Le planning n'a pas bougé : les 5 mots sont à réviser le lendemain.
  await page.clock.setFixedTime(new Date('2026-12-03T09:00:00'))
  await page.reload()
  await expect(page.getByRole('button', { name: 'Réviser 5 mots' })).toBeVisible()
})

test('le tableau d’un verbe se lit en entier sous la feuille de résultat', async ({ page }) => {
  await page.goto('/')
  await startLesson(page, 'Les verbes de tous les jours · 1')
  const panel = page.locator('.sheet .verb-panel').first()
  for (let i = 0; i < 300 && !(await panel.isVisible().catch(() => false)); i++) {
    const cont = page.locator('.sheet').getByRole('button', { name: 'Continuer' })
    if (await cont.isVisible().catch(() => false)) await cont.click()
    else if ((await playStep(page)) === 'done') break
  }
  await expect(panel).toBeVisible()
  await panel.locator('> summary').click()
  const inner = page.locator('.sheet-inner')
  const { scrollH, clientH } = await inner.evaluate((el) => ({ scrollH: el.scrollHeight, clientH: el.clientHeight }))
  // La feuille tient dans l'écran et son contenu défile.
  const box = (await page.locator('.sheet').boundingBox())!
  expect(box.y).toBeGreaterThanOrEqual(0)
  expect(scrollH).toBeGreaterThan(clientH)
  await inner.hover()
  await page.mouse.wheel(0, 2000)
  await expect.poll(() => inner.evaluate((el) => el.scrollTop)).toBeGreaterThan(0)
  await expect(page.locator('.sheet').getByRole('button', { name: 'Continuer' })).toBeInViewport()
  await page.screenshot({ path: 'test-results/verbe-feuille.png' })
})

test('parcours par unités : chaque leçon montre ses mots, une leçon faite se rejoue', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-02T19:00:00') })
  await page.goto('/')
  await expect(page.locator('.unit-head')).toContainText('Dire bonjour')
  await expect(page.locator('.unit-head')).toContainText('0/3 leçons')
  // Avant de commencer : les mots de la leçon.
  await page.locator('.stop.current').click()
  await expect(page.locator('.lesson-words li')).toHaveCount(5)
  await expect(page.locator('.lesson-words')).toContainText('bom dia')
  await page.locator('.lesson-sheet').getByRole('button', { name: 'Commencer' }).click()
  await playUntilDone(page)
  await page.getByRole('button', { name: 'Retour à l’accueil' }).click()

  // Le tram avance : leçon 1 faite, leçon 2 en cours.
  await expect(page.locator('.unit-head')).toContainText('1/3 leçons')
  await expect(page.locator('.stop.done')).toHaveCount(1)
  await expect(page.getByRole('button', { name: /^Leçon 2 :/ })).toHaveClass(/current/)
  await page.getByRole('button', { name: /^Leçon 1 :.*\(faite\)/ }).click()
  await page.getByRole('button', { name: 'Revoir ces mots' }).click()
  await expect(page.locator('.progress')).toBeVisible()
  await playUntilDone(page)
  await expect(page.getByRole('heading', { name: 'Leçon terminée !' })).toBeVisible()

  // On peut aussi choisir une autre unité.
  await page.getByRole('button', { name: 'Retour à l’accueil' }).click()
  await page.locator('.unit-head').click()
  await page.locator('.unit-row', { hasText: 'Au café et au restaurant' }).click()
  await expect(page.locator('.unit-head')).toContainText('Au café et au restaurant')
})
