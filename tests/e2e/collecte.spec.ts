import { expect, test, type Page } from '@playwright/test'

// Collecte anonyme des questions posées à Sardi : avertissement, accord, refus, envoi différé hors ligne.
const SUPA = 'https://exemple-test.supabase.co'

async function setup(page: Page, consent?: 'oui' | 'non') {
  const sent: Record<string, unknown>[] = []
  const heads: Record<string, string>[] = []
  await page.route(`${SUPA}/**`, async (route) => {
    heads.push(route.request().headers())
    sent.push(...(JSON.parse(route.request().postData() ?? '[]') as Record<string, unknown>[]))
    await route.fulfill({ status: 201, body: '' })
  })
  await page.route('https://generativelanguage.googleapis.com/**', (route) =>
    route.fulfill({ status: 200, contentType: 'text/event-stream', body: `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: 'Resposta.' }] } }] })}\n\n` }),
  )
  await page.addInitScript(
    ([url, c]) => {
      ;(window as unknown as { __FALA_TEST__: boolean }).__FALA_TEST__ = true
      ;(window as unknown as { __falaCollecte: unknown }).__falaCollecte = { url, key: 'sb_publishable_test' }
      localStorage.setItem('fala.geminiKey', 'AIza-test-key-0123456789abcdef')
      if (c) localStorage.setItem('fala.partageQuestions', c)
    },
    [SUPA, consent ?? ''] as const,
  )
  await page.goto('/')
  return { sent, heads }
}

async function ask(page: Page, q: string) {
  const box = page.getByPlaceholder(/Écris ou dicte/)
  await box.fill(q)
  await box.press('Enter')
}

test('premier usage : avertissement, accord, la question part anonymement', async ({ page }) => {
  const { sent, heads } = await setup(page)
  await page.getByRole('button', { name: /Demander à Sardi/ }).first().click()
  const notice = page.getByTestId('partage-questions')
  await expect(notice).toBeVisible()
  await page.screenshot({ path: 'test-results/collecte-avertissement.png' })
  await notice.getByRole('button', { name: 'D’accord' }).click()
  await expect(notice).toBeHidden()

  await ask(page, 'Quelle différence entre ser et estar ?')
  await expect(page.locator('.tutor-msg.model')).toContainText('Resposta')
  await expect.poll(() => sent.length).toBe(1)
  expect(sent[0]).toMatchObject({ question: 'Quelle différence entre ser et estar ?', origine: 'ecrit', plateforme: 'web' })
  expect(String(sent[0].appareil)).toMatch(/^[0-9a-f-]{20,}$/)
  // Ni la clé Gemini ni l'écran entier ne partent.
  expect(JSON.stringify(sent[0])).not.toContain('AIza')
  expect(String(sent[0].contexte).length).toBeLessThanOrEqual(300)
  expect(heads[0].apikey).toBe('sb_publishable_test')
  expect(heads[0].authorization).toBeUndefined()

  // Réglages : l'interrupteur est allumé.
  await page.getByRole('button', { name: 'Fermer' }).click()
  await page.getByRole('button', { name: 'Réglages' }).last().click()
  const sw = page.getByRole('switch', { name: 'Partager mes questions à Sardi' })
  await sw.scrollIntoViewIfNeeded()
  await expect(sw).toHaveAttribute('aria-checked', 'true')
  await page.screenshot({ path: 'test-results/collecte-reglages.png' })
  await sw.click()
  await expect(sw).toHaveAttribute('aria-checked', 'false')
})

test('« Non merci » : rien ne part, et on peut changer d’avis dans les Réglages', async ({ page }) => {
  const { sent } = await setup(page)
  await page.getByRole('button', { name: /Demander à Sardi/ }).first().click()
  await page.getByTestId('partage-questions').getByRole('button', { name: 'Non merci' }).click()
  await ask(page, 'Comment dire bonjour ?')
  await expect(page.locator('.tutor-msg.model')).toContainText('Resposta')
  await page.waitForTimeout(500)
  expect(sent).toHaveLength(0)
  // L'avertissement ne revient pas.
  await page.reload()
  await page.getByRole('button', { name: /Demander à Sardi/ }).first().click()
  await expect(page.getByTestId('partage-questions')).toBeHidden()
  expect(await page.evaluate(() => localStorage.getItem('fala.partageQuestions'))).toBe('non')
})

test('sans réseau : la question attend et part au retour du réseau', async ({ page, context }) => {
  const { sent } = await setup(page, 'oui')
  await page.getByRole('button', { name: /Demander à Sardi/ }).first().click()
  await context.setOffline(true)
  await ask(page, 'Pourquoi on dit « pequeno-almoço » ?')
  await page.waitForTimeout(400)
  expect(sent).toHaveLength(0)
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('fala.questionsAEnvoyer') ?? '[]').length)).toBe(1)
  await context.setOffline(false)
  await expect.poll(() => sent.length).toBe(1)
  expect(sent[0].question).toBe('Pourquoi on dit « pequeno-almoço » ?')
  expect(await page.evaluate(() => localStorage.getItem('fala.questionsAEnvoyer'))).toBeNull()
})
