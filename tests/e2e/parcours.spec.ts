import { expect, test } from '@playwright/test'
import { backHome, bigNumber, playStep, playUntilDone, skipTriage } from './helpers'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    ;(window as unknown as { __FALA_TEST__: boolean }).__FALA_TEST__ = true
  })
})

test('parcours complet : leçon du jour, recharger, leçon du lendemain avec révisions et nouveaux mots', async ({ page }) => {
  // Plusieurs leçons, dont la manche de conjugaison de la première leçon du jour : plus long.
  test.slow()
  await page.clock.install({ time: new Date('2026-12-02T19:00:00') })
  await page.goto('/')
  expect(await bigNumber(page)).toBe(0)
  const lesson = page.getByRole('button', { name: /^(Leçon du jour|Encore une leçon)/ })
  await expect(lesson).toContainText('5 nouveaux mots')

  // Premier mot : fiche découverte avant toute question.
  await lesson.click()
  await skipTriage(page)
  await expect(page.locator('.ex-label', { hasText: 'Nouveau mot' })).toBeVisible()
  await expect(page.getByText('Mettre / poser (un objet)', { exact: true })).toBeVisible()
  await expect(page.getByText('Põe o casaco em cima da cadeira.')).toBeVisible()
  await expect(page.getByRole('button', { name: /Écouter lentement/ }).first()).toBeVisible()

  const kinds = await playUntilDone(page, 400, 2)
  expect(kinds.filter((k) => k === 'intro').length).toBeGreaterThanOrEqual(5)
  await expect(page.getByRole('heading', { name: 'Leçon terminée !' })).toBeVisible()
  await expect(page.getByText(/5 nouveaux mots · 1re leçon du jour/)).toBeVisible()
  // Première leçon du jour : la série augmente, son écran passe après « Continuer ».
  await page.getByRole('button', { name: 'Continuer', exact: true }).click()
  const up = page.locator('.streak-up')
  await expect(up.locator('.su-new')).toHaveText('1')
  await expect(up.getByText('jour de série')).toBeVisible()
  await expect(up.locator('.su-day.today .su-dot svg')).toHaveCount(1)
  await page.getByRole('button', { name: 'Retour à l’accueil' }).click()
  expect(await bigNumber(page)).toBe(5)
  await expect(page.locator('.streak.hot')).toContainText('1')
  await expect(lesson).toContainText('Encore une leçon')

  // Fermeture de l'app : la progression est conservée.
  await page.reload()
  expect(await bigNumber(page)).toBe(5)

  // Le lendemain : la série attend la leçon du jour. Les mots d'hier passent d'abord (consolider
  // avant d'apprendre) : pas de nouveau mot tant qu'ils ne sont pas revus.
  await page.clock.setFixedTime(new Date('2026-12-03T09:00:00'))
  await page.reload()
  await expect(page.locator('.streak')).toContainText('1')
  await expect(page.locator('.streak.hot')).toHaveCount(0)
  await expect(lesson).toContainText('Leçon du jour')
  await expect(lesson).toContainText('4 à revoir')
  await expect(lesson).not.toContainText('nouveaux mots')
  await lesson.click()
  const seen = await playUntilDone(page)
  expect(seen.filter((k) => k === 'intro').length).toBe(0)
  await expect(page.getByText(/4 mots revus · 1re leçon du jour/)).toBeVisible()
  await page.getByRole('button', { name: 'Continuer', exact: true }).click()
  await expect(page.locator('.streak-up .su-new')).toHaveText('2')
  await expect(page.locator('.streak-up .su-old')).toHaveText('1')
  await expect(page.getByText('À demain pour le jour 3 !')).toBeVisible()
  // Les deux jours de la série sont cochés dans la semaine (mercredi 2 et jeudi 3).
  await expect(page.locator('.streak-up .su-dot svg')).toHaveCount(2)
  await page.getByRole('button', { name: 'Retour à l’accueil' }).click()
  await expect(page.locator('.streak.hot')).toContainText('2')

  // Mots d'hier revus : les nouveaux mots reviennent dans la leçon suivante.
  await page.clock.setFixedTime(new Date('2026-12-03T09:30:00'))
  await page.reload()
  await expect(lesson).toContainText('Encore une leçon')
  // 4 révisions par leçon : le 5e mot d'hier passe d'abord, sans nouveau mot.
  await expect(lesson).toContainText('1 à revoir')
  await expect(lesson).not.toContainText('nouveaux mots')
  await lesson.click()
  await playUntilDone(page)
  await backHome(page)
  await expect(lesson).toContainText('nouveaux mots')
  await lesson.click()
  const seen2 = await playUntilDone(page)
  expect(seen2.filter((k) => k === 'intro').length).toBeGreaterThanOrEqual(2)
  await backHome(page)
  expect(await bigNumber(page)).toBeGreaterThanOrEqual(7)
})

test('quitter en pleine session puis reprendre', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: /^(Leçon du jour|Encore une leçon)/ }).click()
  for (let i = 0; i < 6; i++) await playStep(page)
  await page.getByRole('button', { name: /Quitter la session/ }).click()
  await page.reload()
  await expect(page.getByRole('button', { name: 'Reprendre ma leçon' })).toBeVisible()
  await page.getByRole('button', { name: 'Reprendre ma leçon' }).click()
  await expect(page.locator(".tram-scene")).toBeVisible()
})

test('une mauvaise réponse est signalée et la bonne réponse affichée', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: /^(Leçon du jour|Encore une leçon)/ }).click()
  await skipTriage(page)
  await page.getByRole('button', { name: 'Je l’ai dit' }).click()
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

test('autant de leçons qu’on veut : les mots déjà appris reviennent sans bouger le planning', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-02T19:00:00') })
  await page.goto('/')
  const lesson = page.getByRole('button', { name: /^(Leçon du jour|Encore une leçon)/ })
  await lesson.click()
  await playUntilDone(page)

  // Rien à réviser ce soir : la leçon suivante reprend 4 des 5 mots (dont 3 à chaud) pour s'entraîner,
  // plus 2 nouveaux (depuis le 18/12). Première leçon du jour : on passe par l'écran de la série.
  await page.getByRole('button', { name: 'Continuer', exact: true }).click()
  await page.getByRole('button', { name: 'Encore une leçon' }).click()
  await expect(page.locator(".tram-scene")).toBeVisible()
  await playUntilDone(page)
  await expect(page.getByText(/4 mots revus · 2 nouveaux mots · 2e leçon du jour/)).toBeVisible()
  await backHome(page)
  expect(await bigNumber(page)).toBe(7)

  // Le planning n'a pas bougé : les 7 mots sont à revoir le lendemain (au plus 4 par leçon).
  await page.clock.setFixedTime(new Date('2026-12-03T09:00:00'))
  await page.reload()
  await expect(lesson).toContainText('4 à revoir')
})

test('le tableau d’un verbe se lit en entier sous la feuille de résultat', async ({ page }) => {
  // La phrase à trou est devenue rare : on la force pour retrouver une phrase avec un verbe.
  await page.addInitScript(() => {
    ;(window as unknown as { __FALA_FORCE_EX__: string }).__FALA_FORCE_EX__ = 'cloze'
  })
  await page.goto('/')
  await page.getByRole('button', { name: /^(Leçon du jour|Encore une leçon)/ }).click()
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
