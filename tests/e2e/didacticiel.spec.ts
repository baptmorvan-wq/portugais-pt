import { expect, test, type Page } from '@playwright/test'

// Didacticiels interactifs de Sardi : coupés pendant les autres tests, rallumés ici.
const SHOTS = process.env.SHOTS
test.use({ colorScheme: process.env.DARK ? 'dark' : 'light' })

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    ;(window as unknown as { __FALA_TEST__: boolean }).__FALA_TEST__ = true
    localStorage.setItem('fala.tutos.test', '1')
  })
})

const bubble = (page: Page) => page.getByRole('dialog', { name: 'Sardi te guide' })

async function shot(page: Page, name: string) {
  if (!SHOTS) return
  await page.waitForTimeout(1600)
  await page.screenshot({ path: `${SHOTS}/${name}.png` })
}

test('première ouverture : visite guidée où l’élève touche lui-même les boutons, puis la leçon', async ({ page }) => {
  await page.goto('/')
  await expect(bubble(page)).toContainText('Moi, c’est Sardi', { timeout: 15000 })
  await shot(page, '1-bonjour')
  await bubble(page).getByRole('button', { name: 'Suivant' }).click()
  await expect(bubble(page)).toContainText('Ton tableau du jour')
  await shot(page, '2-tableau')
  await bubble(page).getByRole('button', { name: 'Suivant' }).click()
  await expect(bubble(page)).toContainText('Ta série de jours')
  await bubble(page).getByRole('button', { name: 'Suivant' }).click()
  await expect(bubble(page)).toContainText('ton niveau de portugais')
  await bubble(page).getByRole('button', { name: 'Suivant' }).click()

  // Étape « à toi » : seul le bouton entouré réagit.
  await expect(bubble(page)).toContainText('Touche-moi')
  await expect(bubble(page).getByRole('button', { name: 'Suivant' })).toHaveCount(0)
  await shot(page, '3-touche-sardi')
  const tab = await page.locator('.tab', { hasText: 'Mots' }).boundingBox()
  await page.mouse.click(tab!.x + tab!.width / 2, tab!.y + tab!.height / 2)
  await expect(page.getByRole('heading', { name: 'Vocabulaire' })).toHaveCount(0)
  await page.locator('.sardi-fab').click()
  await expect(page.locator('.tutor-sheet')).toBeVisible()
  await expect(bubble(page)).toContainText('tu me demandes ce que tu veux')
  await shot(page, '4-fenetre-sardi')
  await bubble(page).getByRole('button', { name: 'Suivant' }).click()
  await expect(bubble(page)).toContainText('Touche la croix')
  await page.locator('.tutor-sheet').getByRole('button', { name: 'Fermer' }).click()
  await expect(page.locator('.tutor-sheet')).toHaveCount(0)
  await expect(bubble(page)).toContainText('les autres sections')
  await bubble(page).getByRole('button', { name: 'Suivant' }).click()
  await expect(bubble(page)).toContainText('tout se travaille dans tes leçons')
  await bubble(page).getByRole('button', { name: 'Suivant' }).click()
  await expect(bubble(page)).toContainText('Changer d’objectif')
  await bubble(page).getByRole('button', { name: 'Suivant' }).click()
  await expect(bubble(page)).toContainText('Lance ta leçon du jour')
  await shot(page, '5-lance-la-lecon')
  await page.locator('.hero .cta').click()

  // La leçon commence : son propre didacticiel prend le relais.
  await expect(bubble(page)).toContainText('Le tram avance', { timeout: 10000 })
  await shot(page, '6-lecon-tram')
  for (let k = 0; k < 3; k++) await bubble(page).getByRole('button', { name: 'Suivant' }).click()
  await expect(bubble(page)).toContainText('connais déjà')
  await bubble(page).getByRole('button', { name: 'Compris !' }).click()
  await expect(bubble(page)).toHaveCount(0)
  await page.getByRole('button', { name: 'Je ne les connais pas, on continue' }).click()

  // Premier nouveau mot : Sardi montre la fiche, puis l'élève touche « Je l'ai dit ».
  await expect(bubble(page)).toContainText('Un nouveau mot', { timeout: 10000 })
  await shot(page, '7-nouveau-mot')
  await bubble(page).getByRole('button', { name: 'Suivant' }).click()
  await bubble(page).getByRole('button', { name: 'Suivant' }).click()
  await expect(bubble(page)).toContainText('Je l’ai dit')
  await page.locator('[data-tuto="je-l-ai-dit"]').click()
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('fala.tutos') ?? '[]'))).toEqual(expect.arrayContaining(['accueil', 'lecon', 'nouveau-mot']))
  await bubble(page).getByRole('button', { name: 'Passer' }).click({ timeout: 4000 }).catch(() => undefined)

  // Une fois vu, il ne revient pas.
  await page.reload()
  await page.waitForTimeout(2500)
  await expect(bubble(page)).toHaveCount(0)
})

test('Réglages › Didacticiels › Revoir : emmène sur la section et rejoue', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('fala.tutos', JSON.stringify(['accueil', 'conjugaison', 'mots'])))
  await page.goto('/')
  await page.locator('.tab', { hasText: 'Réglages' }).click()
  const row = page.locator('.tuto-settings .row', { hasText: 'La conjugaison' })
  await row.getByRole('button', { name: 'Revoir' }).click()
  await expect(page.getByRole('heading', { name: 'Conjugaison' })).toBeVisible()
  await expect(bubble(page)).toContainText('Bienvenue dans la conjugaison', { timeout: 10000 })
  await bubble(page).getByRole('button', { name: 'Suivant' }).click()
  await expect(bubble(page)).toContainText('à voix haute ou à l’écrit')
  await shot(page, '8-conjugaison')
  await bubble(page).getByRole('button', { name: 'Passer' }).click()
  await expect(bubble(page)).toHaveCount(0)

  // Section Mots : toucher un mot l'ouvre et Sardi explique la fiche.
  await page.locator('.tab', { hasText: 'Réglages' }).click()
  await page.locator('.tuto-settings .row', { hasText: 'Mes mots' }).getByRole('button', { name: 'Revoir' }).click()
  await expect(bubble(page)).toContainText('Tout ton vocabulaire', { timeout: 10000 })
  await bubble(page).getByRole('button', { name: 'Suivant' }).click()
  await bubble(page).getByRole('button', { name: 'Suivant' }).click()
  await expect(bubble(page)).toContainText('Touche un mot')
  await page.locator('.word-row').first().click()
  await expect(bubble(page)).toContainText('Tu peux l’écouter')
  await shot(page, '9-mots')
  await bubble(page).getByRole('button', { name: 'Compris !' }).click()
  await expect(bubble(page)).toHaveCount(0)

  // Didacticiel sans onglet : il reviendra au prochain passage.
  await page.locator('.tab', { hasText: 'Réglages' }).click()
  await page.locator('.tuto-settings .row', { hasText: 'Une leçon' }).getByRole('button', { name: 'Revoir' }).click()
  await expect(page.locator('.tuto-settings')).toContainText('reviendra à ta prochaine leçon')
})
