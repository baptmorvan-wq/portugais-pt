import { expect, test } from '@playwright/test'
import { skipTriage } from './helpers'

// Micro simulé par Chromium (bip de test) et Gemini simulé : on vérifie le parcours de la dictée.
test.use({
  launchOptions: { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] },
  permissions: ['microphone'],
})

test('dicter une question au robot remplit la case, puis on l’envoie', async ({ page }) => {
  const bodies: { contents: { parts: Record<string, unknown>[] }[] }[] = []
  await page.route('https://generativelanguage.googleapis.com/**', async (route) => {
    const body = JSON.parse(route.request().postData() ?? '{}')
    bodies.push(body)
    const isAudio = !!body.contents?.[0]?.parts?.[0]?.inlineData
    const text = isAudio ? 'Quelle est la différence entre pôr et colocar ?' : 'Les deux veulent dire **mettre**.'
    await route.fulfill({ status: 200, contentType: 'text/event-stream', body: `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] })}\n\n` })
  })
  await page.addInitScript(() => {
    ;(window as unknown as { __FALA_TEST__: boolean }).__FALA_TEST__ = true
    localStorage.setItem('fala.geminiKey', 'AIza-test-key-0123456789abcdef')
    // Compte les ouvertures du micro (chacune = une demande d'autorisation sur iPhone).
    const w = window as unknown as { __gum: number }
    w.__gum = 0
    const orig = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
    navigator.mediaDevices.getUserMedia = (c) => {
      w.__gum++
      return orig(c)
    }
  })
  await page.goto('/')
  await page.getByRole('button', { name: /^(Leçon du jour|Encore une leçon)/ }).click()
  await skipTriage(page)
  await page.getByRole('button', { name: 'Poser une question au robot' }).first().click()

  await page.getByRole('button', { name: 'Dicter ma question' }).click()
  await expect(page.getByText(/Je t’écoute/)).toBeVisible()
  await page.waitForTimeout(1500)
  await page.screenshot({ path: 'test-results/dictee-ecoute.png' })
  await page.getByRole('button', { name: 'Terminé' }).click()

  const box = page.getByPlaceholder(/Écris ou dicte/)
  await expect(box).toHaveValue('Quelle est la différence entre pôr et colocar ?')
  const audio = bodies[0].contents[0].parts[0].inlineData as { mimeType: string; data: string }
  expect(audio.mimeType).toMatch(/^audio\//)
  expect(audio.data.length).toBeGreaterThan(100)

  await page.getByRole('button', { name: 'Envoyer' }).click()
  await expect(page.locator('.tutor-msg.model')).toContainText('mettre')

  // Deuxième dictée : le micro déjà ouvert est réutilisé, pas de nouvelle demande.
  await page.getByRole('button', { name: 'Dicter ma question' }).click()
  await page.waitForTimeout(800)
  await page.getByRole('button', { name: 'Terminé' }).click()
  await expect(page.getByPlaceholder(/Écris ou dicte/)).toHaveValue('Quelle est la différence entre pôr et colocar ?')
  expect(await page.evaluate(() => (window as unknown as { __gum: number }).__gum)).toBe(1)
  await page.screenshot({ path: 'test-results/dictee-reponse.png' })
})
