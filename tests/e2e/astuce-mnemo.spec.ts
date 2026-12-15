import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    ;(window as unknown as { __FALA_TEST__: boolean }).__FALA_TEST__ = true
  })
})

const TIP = '**Obrigado** : « oh, brigand » qui te rend ton sac, tu lui dis merci !'

test('Sardi propose une astuce pour un mot difficile, gardée sur l’appareil', async ({ page }) => {
  let calls = 0
  await page.route('https://generativelanguage.googleapis.com/**', async (route) => {
    calls++
    const body = `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: TIP }] } }] })}\n\n`
    await route.fulfill({ status: 200, headers: { 'content-type': 'text/event-stream', 'access-control-allow-origin': '*' }, body })
  })
  await page.goto('/')
  await page.evaluate(() => indexedDB.databases().then((dbs) => Promise.all(dbs.map((d) => indexedDB.deleteDatabase(d.name!)))))
  await page.goto('/')
  await page.getByRole('button', { name: /Leçon du jour/ }).waitFor()
  // Un mot appris il y a 3 jours, raté 3 fois sur 4 : il est « difficile ».
  const word = await page.evaluate(async () => {
    localStorage.setItem('fala.geminiKey', 'cle-de-test')
    const voc = await fetch('./data/vocabulaire.json').then((x) => x.json())
    const it = voc.items.find((i: { kind: string }) => i.kind !== 'expression') ?? voc.items[0]
    const day = 86400000
    const t0 = Date.now() - 3 * day
    await new Promise<void>((res, rej) => {
      const r = indexedDB.open('portugais-pt')
      r.onerror = () => rej(r.error)
      r.onsuccess = () => {
        const tx = r.result.transaction(['cards', 'logs'], 'readwrite')
        tx.objectStore('cards').put({
          id: it.id,
          fsrs: { due: new Date(t0 + day), stability: 1, difficulty: 6, elapsed_days: 0, scheduled_days: 1, learning_steps: 0, reps: 4, lapses: 2, state: 2, last_review: new Date(t0) },
          introducedAt: new Date(t0),
          learnedAt: new Date(t0),
          correct: 1,
          wrong: 3,
        })
        const logs = tx.objectStore('logs')
        ;[true, false, false, false].forEach((c, i) => logs.add({ itemId: it.id, at: new Date(t0 + i * 60000), exercise: 'fr2pt', correct: c, ms: 3000 }))
        tx.oncomplete = () => res()
        tx.onerror = () => rej(tx.error)
      }
    })
    return it.pt as string
  })
  await page.goto('/')
  await page.getByRole('button', { name: 'Voir la liste' }).click()
  await page.locator('.word-row', { hasText: word }).first().click()
  await expect(page.locator('.mnemo')).toContainText('oh, brigand')
  await expect(page.locator('.mnemo b')).toHaveText('Obrigado')
  await page.locator('.mnemo').scrollIntoViewIfNeeded()
  await page.evaluate(() => window.scrollBy(0, 120))
  await page.screenshot({ path: 'test-results/astuce-liste.png' })
  expect(calls).toBe(1)

  // « Une autre astuce » : nouvelle demande, en donnant l'ancienne à éviter.
  let asked = ''
  await page.unroute('https://generativelanguage.googleapis.com/**')
  await page.route('https://generativelanguage.googleapis.com/**', async (route) => {
    calls++
    asked = route.request().postData() ?? ''
    const body = `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: 'Autre idée pour **' + word + '**.' } ] } }] })}\n\n`
    await route.fulfill({ status: 200, headers: { 'content-type': 'text/event-stream', 'access-control-allow-origin': '*' }, body })
  })
  await page.getByRole('button', { name: 'Une autre astuce' }).click()
  await expect(page.locator('.mnemo')).toContainText('Autre idée')
  expect(asked).toContain('oh, brigand')

  // En séance, après une erreur sur ce mot : l'astuce gardée s'affiche, sans nouvel appel.
  const before = calls
  await page.locator('.tabbar').getByRole('button').first().click()
  await page.getByRole('button', { name: 'Retravailler mes mots difficiles' }).click()
  for (let i = 0; i < 40 && !(await page.locator('.sheet').count()); i++) {
    const wrongChoice = page.locator('.choices .choice:not([data-correct])').first()
    const input = page.locator('input[data-answer]')
    if (await wrongChoice.count()) await wrongChoice.click()
    else if (await input.count()) {
      await input.fill('zzz')
      await page.getByRole('button', { name: 'Vérifier' }).click()
    } else {
      const skip = page.getByRole('button', { name: /Je ne peux pas (parler|écouter)/ }).first()
      if (await skip.isVisible().catch(() => false)) await skip.click()
      else await page.waitForTimeout(200)
    }
  }
  await expect(page.locator('.sheet .mnemo')).toContainText('Autre idée')
  await page.locator('.sheet .mnemo').scrollIntoViewIfNeeded()
  await page.screenshot({ path: 'test-results/astuce-erreur.png' })
  expect(calls).toBe(before)
})
