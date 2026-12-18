import { expect, test, type Page } from '@playwright/test'
import { playStep } from './helpers'

// Traduire une phrase française en portugais : écrite ou dictée, relue, jugée par Sardi (toute
// traduction juste acceptée), indice + 2e essai si le mot révisé est faux, correction minimale.

test.use({
  launchOptions: { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] },
  permissions: ['microphone'],
})

const sse = (obj: unknown) => `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: typeof obj === 'string' ? obj : JSON.stringify(obj) }] } }] })}\n\n`

async function openPhrase(page: Page, key: boolean) {
  await page.addInitScript((withKey) => {
    const w = window as unknown as { __FALA_TEST__: boolean; __FALA_FORCE_EX__: string }
    w.__FALA_TEST__ = true
    w.__FALA_FORCE_EX__ = 'phrase'
    if (withKey) localStorage.setItem('fala.geminiKey', 'AIza-test-key-0123456789abcdef')
  }, key)
  await page.goto('/')
  await page.getByRole('button', { name: /^(Leçon du jour|Encore une leçon)/ }).click()
  const box = page.getByRole('textbox', { name: 'Ta traduction en portugais' })
  for (let i = 0; i < 40; i++) {
    if (await box.isVisible().catch(() => false)) return page.locator('.phrase-ex')
    await page.waitForTimeout(250)
    if (await page.locator('.phrase-ex').isVisible().catch(() => false)) continue
    await playStep(page)
  }
  throw new Error('Pas de phrase à traduire')
}

test('Sardi juge : indice et 2e essai, puis correction minimale', async ({ page }) => {
  const asked: string[] = []
  await page.route(/generativelanguage\.googleapis\.com/, async (route) => {
    const body = route.request().postData() ?? ''
    asked.push(body)
    const second = asked.length > 1
    const verdict = second
      ? { phrase: 'partiel', cible: 'ok', bresil: false, corrige: 'Eu tenho de ir agora mesmo.', indice: '', note: 'Le mot est juste ; « tenho de » : avec « de » au Portugal.', variantes: ['Tenho de me ir embora.'] }
      : { phrase: 'faux', cible: 'fausse', bresil: false, corrige: '', indice: 'faux ami ?', note: '', variantes: [] }
    await route.fulfill({ status: 200, contentType: 'text/event-stream', body: sse(verdict) })
  })
  const ex = await openPhrase(page, true)
  await expect(ex.locator('.phrase-fr')).not.toBeEmpty()
  await expect(ex.getByText(/Avec le mot appris pour/)).toBeVisible()
  await page.screenshot({ path: 'test-results/phrase-question.png' })

  const box = ex.getByRole('textbox', { name: 'Ta traduction en portugais' })
  await box.fill('Eu tenho que ir agora')
  await ex.getByRole('button', { name: 'Vérifier' }).click()
  // Le mot révisé est faux : un indice, un seul nouvel essai, rien n'est encore noté.
  await expect(ex.getByText('faux ami ?')).toBeVisible()
  await expect(ex.getByText('Dernier essai.')).toBeVisible()
  await expect(page.locator('.sheet')).toHaveCount(0)
  await expect(box).toHaveValue('Eu tenho que ir agora')
  await page.screenshot({ path: 'test-results/phrase-indice.png' })
  const req = JSON.parse(asked[0]).contents[0].parts[0].text as string
  expect(req).toContain('Phrase française :')
  expect(req).toContain('Mot cible :')
  expect(req).toContain('Eu tenho que ir agora')

  await box.fill('Eu tenho que ir agora mesmo')
  await ex.getByRole('button', { name: 'Vérifier' }).click()
  const sheet = page.locator('.sheet.ok')
  await expect(sheet.getByRole('heading', { name: 'Trouvé avec un indice' })).toBeVisible()
  // Correction minimale : les mots changés sont marqués, le reste de la phrase est gardé.
  await expect(sheet.locator('.diff-del')).toHaveText(['que'])
  await expect(sheet.locator('.diff-add')).toHaveText(['de'])
  await expect(sheet.getByText(/avec « de » au Portugal/)).toBeVisible()
  await expect(sheet.getByText('On peut aussi dire')).toBeVisible()
  await expect(sheet.getByText(/Le mot révisé/)).toBeVisible()
  expect(JSON.parse(asked[1]).contents[0].parts[0].text).toContain('2e essai')
  await page.screenshot({ path: 'test-results/phrase-correction.png' })
})

test('sans Sardi : la référence recopiée compte juste, sinon on se juge soi-même', async ({ page }) => {
  const ex = await openPhrase(page, false)
  const ref = (await ex.getAttribute('data-ref'))!
  await ex.getByRole('textbox', { name: 'Ta traduction en portugais' }).fill(ref.toLowerCase().replace(/[.!?]$/, ''))
  await ex.getByRole('button', { name: 'Vérifier' }).click()
  await expect(page.locator('.sheet.ok')).toBeVisible()
  await page.locator('.sheet').getByRole('button', { name: 'Continuer' }).click()

  const box = page.getByRole('textbox', { name: 'Ta traduction en portugais' })
  for (let i = 0; i < 40 && !(await box.isVisible().catch(() => false)); i++) {
    await page.waitForTimeout(250)
    if (!(await page.locator('.phrase-ex').isVisible().catch(() => false))) await playStep(page)
  }
  await box.fill('Não sei dizer isto')
  await page.getByRole('button', { name: 'Vérifier' }).click()
  await expect(page.getByText('Une traduction possible')).toBeVisible()
  await page.screenshot({ path: 'test-results/phrase-sans-sardi.png' })
  await page.getByRole('button', { name: 'Pas juste' }).click()
  await expect(page.locator('.sheet.ko').getByRole('heading', { name: 'Il reviendra bientôt' })).toBeVisible()
})

test.describe('dictée', () => {
  test('dicter la phrase : le texte arrive dans la case, on le corrige avant de vérifier', async ({ page }) => {
    await page.routeWebSocket(/generativelanguage\.googleapis\.com/, (ws) => ws.close())
    const bodies: { systemInstruction: { parts: { text: string }[] }; contents: { parts: Record<string, unknown>[] }[] }[] = []
    await page.route(/generativelanguage\.googleapis\.com/, async (route) => {
      const body = JSON.parse(route.request().postData() ?? '{}')
      bodies.push(body)
      const isAudio = !!body.contents?.[0]?.parts?.[0]?.inlineData
      const out = isAudio ? 'Eu gosto muito de cafe' : { phrase: 'juste', cible: 'ok', bresil: false, corrige: '', indice: '', note: 'Parfait.', variantes: [] }
      await route.fulfill({ status: 200, contentType: 'text/event-stream', body: sse(out) })
    })
    const ex = await openPhrase(page, true)
    await ex.getByRole('button', { name: 'Dicter ma phrase' }).click()
    await expect(ex.getByText('Je t’écoute…')).toBeVisible()
    await page.waitForTimeout(1200)
    await ex.getByRole('button', { name: 'Terminé' }).click()
    const box = ex.getByRole('textbox', { name: 'Ta traduction en portugais' })
    await expect(box).toHaveValue('Eu gosto muito de cafe')
    // La transcription garde les fautes : c'est un brouillon à relire.
    const audio = bodies.find((b) => b.contents[0].parts[0].inlineData)!
    expect(audio.systemInstruction.parts[0].text).toContain('ne corrige PAS')
    await expect(ex.getByText(/Relis ta phrase/)).toBeVisible()
    await box.fill('Eu gosto muito de café.')
    await page.screenshot({ path: 'test-results/phrase-dictee.png' })
    await ex.getByRole('button', { name: 'Vérifier' }).click()
    await expect(page.locator('.sheet.ok')).toBeVisible()
    await expect(page.locator('.sheet').getByText('Parfait.')).toBeVisible()
  })

  test('dictée en direct : portugais imposé, et une phrase écrite en espagnol est retranscrite en portugais', async ({ page }) => {
    let langs: unknown = null
    await page.routeWebSocket(/generativelanguage\.googleapis\.com/, (ws) => {
      const send = (o: unknown) => ws.send(JSON.stringify(o))
      ws.onMessage((m) => {
        const d = JSON.parse(String(m))
        if (d.setup) {
          langs = d.setup.inputAudioTranscription?.languageCodes
          send({ setupComplete: {} })
          setTimeout(() => send({ serverContent: { inputTranscription: { text: 'Yo quiero mucho café' } } }), 300)
        }
      })
    })
    let transcribeCalls = 0
    await page.route(/generativelanguage\.googleapis\.com/, async (route) => {
      const body = JSON.parse(route.request().postData() ?? '{}')
      const isAudio = !!body.contents?.[0]?.parts?.[0]?.inlineData
      if (isAudio) transcribeCalls++
      const out = isAudio ? 'Eu gosto muito de café' : { phrase: 'juste', cible: 'ok', bresil: false, corrige: '', indice: '', note: 'Parfait.', variantes: [] }
      await route.fulfill({ status: 200, contentType: 'text/event-stream', body: sse(out) })
    })
    const ex = await openPhrase(page, true)
    await ex.getByRole('button', { name: 'Dicter ma phrase' }).click()
    await expect(ex.getByText('Je t’écoute…')).toBeVisible()
    await page.waitForTimeout(1200)
    await ex.getByRole('button', { name: 'Terminé' }).click()
    const box = ex.getByRole('textbox', { name: 'Ta traduction en portugais' })
    await expect(box).toHaveValue('Eu gosto muito de café')
    expect(langs).toEqual(['pt-PT'])
    expect(transcribeCalls).toBe(1)
  })
})

test('« Je ne sais pas » : les mots de la phrase à remettre dans l’ordre, pas la traduction', async ({ page }) => {
  const ex = await openPhrase(page, false)
  const ref = (await ex.getAttribute('data-ref'))!
  await ex.getByRole('button', { name: 'Je ne sais pas' }).click()
  // Pas de correction tout de suite : des mots à placer.
  await expect(page.locator('.sheet')).toHaveCount(0)
  const tiles = page.locator('.phrase-tiles')
  await expect(tiles.getByText('Remets les mots dans l’ordre')).toBeVisible()
  const answer = (await tiles.locator('.answer-line').getAttribute('data-answer'))!
  expect(answer.toLowerCase()).toBe(ref.replace(/[.,!?;:«»"…¿¡]/g, '').toLowerCase())
  await page.screenshot({ path: 'test-results/phrase-je-ne-sais-pas-mots.png' })
  // Touche les mots dans le bon ordre.
  const bank = tiles.locator('.tiles .drag-tile')
  for (const w of answer.split(' ')) {
    const n = await bank.count()
    for (let i = 0; i < n; i++) {
      const t = bank.nth(i)
      if ((await t.getAttribute('class'))!.includes('used')) continue
      if ((await t.textContent()) === w) {
        await t.click()
        break
      }
    }
  }
  await tiles.getByRole('button', { name: 'Vérifier' }).click()
  const sheet = page.locator('.sheet.ok')
  await expect(sheet.getByRole('heading', { name: 'Phrase remise dans l’ordre' })).toBeVisible()
  await expect(sheet.getByText('La phrase', { exact: true })).toBeVisible()
  await page.screenshot({ path: 'test-results/phrase-je-ne-sais-pas-juste.png' })
})
