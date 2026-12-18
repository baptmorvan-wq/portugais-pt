import { expect, test } from '@playwright/test'
import { skipTriage } from './helpers'

// Micro simulé par Chromium (bip de test) et Gemini simulé : on vérifie le parcours de la dictée.
test.use({
  launchOptions: { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] },
  permissions: ['microphone'],
})

test('dicter une question au robot remplit la case, puis on l’envoie', async ({ page }) => {
  // Le direct (Gemini Live) refuse la connexion : on retombe sur la transcription à la fin.
  await page.routeWebSocket(/generativelanguage\.googleapis\.com/, (ws) => ws.close())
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
  await page.getByRole('button', { name: /à Sardi/ }).first().click()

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

test('dictée en direct : le texte s’écrit pendant qu’on parle, et la phrase reste entière', async ({ page }) => {
  let setup: Record<string, unknown> | null = null
  let audioChunks = 0
  let ended = false
  const LONG =
    'Bonjour Sardi, est-ce que tu peux m’expliquer la différence entre estar a falar et falar, et aussi quand on utilise ficar à la place de estar dans une phrase de tous les jours à Lisbonne ?'
  await page.routeWebSocket(/generativelanguage\.googleapis\.com/, (ws) => {
    const send = (o: unknown) => ws.send(JSON.stringify(o))
    ws.onMessage((m) => {
      const d = JSON.parse(String(m))
      if (d.setup) {
        setup = d.setup
        send({ setupComplete: {} })
        // Google renvoie des hypothèses pendant qu'on parle, puis la phrase finie.
        const words = LONG.split(' ')
        words.forEach((_, i) => setTimeout(() => send({ serverContent: { interimInputTranscription: { text: words.slice(0, i + 1).join(' ') } } }), 300 + i * 40))
        setTimeout(() => send({ serverContent: { inputTranscription: { text: LONG } } }), 300 + words.length * 40 + 100)
      } else if (d.realtimeInput?.audio) audioChunks++
      else if (d.realtimeInput?.audioStreamEnd) ended = true
    })
  })
  let transcribeCalls = 0
  await page.route('https://generativelanguage.googleapis.com/**', async (route) => {
    const body = JSON.parse(route.request().postData() ?? '{}')
    if (body.contents?.[0]?.parts?.[0]?.inlineData) transcribeCalls++
    await route.fulfill({ status: 200, contentType: 'text/event-stream', body: `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: 'Bonne question !' }] } }] })}\n\n` })
  })
  await page.addInitScript(() => {
    ;(window as unknown as { __FALA_TEST__: boolean }).__FALA_TEST__ = true
    localStorage.setItem('fala.geminiKey', 'AIza-test-key-0123456789abcdef')
  })
  await page.goto('/')
  await page.getByRole('button', { name: /^(Leçon du jour|Encore une leçon)/ }).click()
  await skipTriage(page)
  await page.getByRole('button', { name: /à Sardi/ }).first().click()

  await page.getByRole('button', { name: 'Dicter ma question' }).click()
  const live = page.getByTestId('dictee-direct')
  // Le texte apparaît pendant qu'on parle (avant d'appuyer sur Terminé).
  await expect(live).toContainText('Bonjour Sardi, est-ce')
  await page.screenshot({ path: 'test-results/dictee-direct-1.png' })
  await expect(live).toContainText('à Lisbonne ?')
  await page.screenshot({ path: 'test-results/dictee-direct-2.png' })
  expect((setup as { model?: string } | null)?.model).toBe('models/gemini-3.5-transcribe-live')
  // Langues imposées (sinon Google prend souvent le portugais pour de l'espagnol).
  expect((setup as { inputAudioTranscription?: { languageCodes?: string[] } } | null)?.inputAudioTranscription?.languageCodes).toEqual(['fr-FR', 'pt-PT'])
  expect(audioChunks).toBeGreaterThan(3)

  await page.getByRole('button', { name: 'Terminé' }).click()
  const box = page.getByPlaceholder(/Écris ou dicte/)
  await expect(box).toHaveValue(LONG)
  expect(ended).toBe(true)
  // Pas de deuxième transcription : le texte du direct suffit.
  expect(transcribeCalls).toBe(0)
  // La phrase entière est visible : la case a grandi, rien n'est coupé.
  const dims = await box.evaluate((el: HTMLTextAreaElement) => [el.scrollHeight, el.clientHeight, el.offsetWidth, getComputedStyle(el).boxSizing, el.style.height])
  const fits = dims[0] <= dims[1] + 2 && (dims[1] as number) > 70
  expect(fits).toBe(true)
  await page.screenshot({ path: 'test-results/dictee-direct-3.png' })
  await page.getByRole('button', { name: 'Envoyer' }).click()
  await expect(page.locator('.tutor-msg.user')).toHaveText(LONG)
})
