import { expect, test, type Page } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    ;(window as unknown as { __FALA_TEST__: boolean }).__FALA_TEST__ = true
  })
})

/** Marque les n premiers mots du catalogue comme appris il y a quelques jours. */
async function learnFirst(page: Page, n: number) {
  await page.evaluate(async (n) => {
    const [voc, conj] = await Promise.all([fetch('./data/vocabulaire.json').then((x) => x.json()), fetch('./data/conjugaisons.json').then((x) => x.json())])
    const items = [...voc.items, ...conj.items].sort((a: { rank: number }, b: { rank: number }) => a.rank - b.rank).slice(0, n)
    const day = 86400000
    const t0 = Date.now() - 5 * day
    await new Promise<void>((res, rej) => {
      const r = indexedDB.open('portugais-pt')
      r.onerror = () => rej(r.error)
      r.onsuccess = () => {
        const tx = r.result.transaction(['cards'], 'readwrite')
        for (const it of items)
          tx.objectStore('cards').put({
            id: it.id,
            fsrs: { due: new Date(Date.now() + 10 * day), stability: 20, difficulty: 4, elapsed_days: 0, scheduled_days: 15, learning_steps: 0, reps: 4, lapses: 0, state: 2, last_review: new Date(t0) },
            introducedAt: new Date(t0),
            learnedAt: new Date(t0),
            correct: 4,
            wrong: 0,
          })
        tx.oncomplete = () => res()
        tx.onerror = () => rej(tx.error)
      }
    })
  }, n)
}

async function fresh(page: Page) {
  await page.goto('/')
  await page.evaluate(() => indexedDB.databases().then((dbs) => Promise.all(dbs.map((d) => indexedDB.deleteDatabase(d.name!)))))
  await page.goto('/')
  await page.getByRole('button', { name: /Leçon du jour/ }).waitFor()
}

test('pas d’histoire tant que trop peu de mots sont appris', async ({ page }) => {
  await fresh(page)
  await learnFirst(page, 30)
  await page.goto('/')
  await page.getByRole('button', { name: /Leçon du jour/ }).waitFor()
  await page.waitForTimeout(500)
  await expect(page.getByRole('heading', { name: 'Histoire du jour' })).toHaveCount(0)
})

test('histoire du jour : lecture, mot touché, français appuyé, histoire lue', async ({ page }) => {
  await fresh(page)
  await learnFirst(page, 230)
  await page.goto('/')
  const card = page.locator('.story-card')
  await expect(card).toBeVisible()
  await expect(card).toContainText('% de mots que tu connais')
  const title = (await card.locator('b').textContent())!
  await card.scrollIntoViewIfNeeded()
  await page.locator('#splash').waitFor({ state: 'detached' }).catch(() => undefined)
  await page.waitForTimeout(800)
  await page.screenshot({ path: 'test-results/histoire-accueil.png' })
  await card.click()

  await expect(page.getByRole('heading', { level: 1 })).toHaveText(title)
  const text = page.locator('.story-text')
  await expect(text).toBeVisible()
  // Un mot touché donne sa traduction.
  await text.locator('.gw').nth(1).click()
  await expect(page.locator('.gloss-pop')).toBeVisible()
  await expect(page.locator('.gloss-pop')).not.toContainText('—')
  await page.screenshot({ path: 'test-results/histoire-lecture.png' })

  // Lecture à voix haute : la première phrase est mise en avant, « Arrêter » coupe.
  await page.getByRole('button', { name: 'Écouter l’histoire' }).click()
  await expect(page.locator('.story-s.on')).toHaveCount(1)
  await page.getByRole('button', { name: 'Arrêter' }).click()
  await expect(page.locator('.story-s.on')).toHaveCount(0)

  // « FR » gardé appuyé : la version française.
  const fr = page.getByRole('button', { name: 'Garder appuyé pour voir en français' })
  const box = (await fr.boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await expect(page.locator('.story-text')).toHaveAttribute('aria-label', 'Histoire en français')
  await page.screenshot({ path: 'test-results/histoire-fr.png' })
  await page.mouse.up()
  await expect(page.locator('.story-text')).toHaveAttribute('aria-label', 'Histoire en portugais')

  await page.getByRole('button', { name: /J’ai lu l’histoire/ }).click()
  await expect(page.getByRole('heading', { name: 'Muito bem!' })).toBeVisible()
  await page.screenshot({ path: 'test-results/histoire-fin.png' })
  await page.getByRole('button', { name: 'Continuer' }).click()

  // De retour à l'accueil, l'histoire du jour est marquée lue (on peut la relire).
  await expect(page.locator('.story-card.read')).toContainText(title)
  await expect(page.locator('.story-card.read')).toContainText('Lue')
})

for (const theme of ['light', 'dark'] as const)
  test(`histoire pas encore lue : écouter d’abord, puis le texte (${theme})`, async ({ page }) => {
    await page.addInitScript(() => {
      const voice = { lang: 'pt-PT', name: 'Joana', voiceURI: 'joana', default: true, localService: true }
      speechSynthesis.getVoices = () => [voice as unknown as SpeechSynthesisVoice]
      speechSynthesis.speak = (u: SpeechSynthesisUtterance) => void setTimeout(() => u.onend?.(new Event('end') as SpeechSynthesisEvent), 20)
    })
    await page.emulateMedia({ colorScheme: theme })
    await fresh(page)
    await learnFirst(page, 230)
    await page.goto('/')
    const card = page.locator('.story-card')
    await card.click()
    const cyc = page.locator('.story-cycle')
    await expect(cyc).toBeVisible()
    await expect(page.locator('.story-text')).toHaveCount(0)
    await expect(cyc.getByText('Écoute l’histoire sans le texte.')).toBeVisible()
    await cyc.getByRole('button', { name: 'Écouter', exact: true }).click()
    await expect(cyc.getByRole('button', { name: 'Réécouter' })).toBeVisible({ timeout: 10000 })
    await page.screenshot({ path: `test-results/histoire-ecouter-${theme}.png` })
    await cyc.getByRole('button', { name: 'Continuer' }).click()
    // Sens global : le bon titre français parmi trois.
    await expect(cyc.getByText('De quoi parle l’histoire ?')).toBeVisible()
    await expect(cyc.locator('.listen-choices .choice')).toHaveCount(3)
    await cyc.locator('.choice:not([data-correct])').first().click()
    await expect(cyc.locator('.choice.right')).toHaveCount(1)
    await page.screenshot({ path: `test-results/histoire-sens-${theme}.png` })
    await cyc.getByRole('button', { name: 'Continuer' }).click()
    // Mots entendus : six mots, deux pièges.
    await expect(cyc.getByText('Touche les mots que tu as entendus.')).toBeVisible()
    await expect(cyc.locator('.heard-chip')).toHaveCount(6)
    const good = cyc.locator('.heard-chip[data-correct]')
    await expect(good).toHaveCount(4)
    await good.nth(0).click()
    await good.nth(1).click()
    await cyc.locator('.heard-chip:not([data-correct])').first().click()
    await cyc.getByRole('button', { name: 'Vérifier' }).click()
    await expect(cyc.locator('.heard-chip.wrong')).toHaveCount(1)
    await expect(cyc.locator('.heard-chip.missed')).toHaveCount(2)
    await page.screenshot({ path: `test-results/histoire-mots-${theme}.png` })
    await cyc.getByRole('button', { name: 'Continuer' }).click()
    // Dictée : une faute, corrigée mot à mot.
    const input = cyc.getByLabel('La phrase entendue')
    const answer = (await input.getAttribute('data-answer'))!
    const words = answer.split(' ')
    await input.fill(words.slice(0, -1).join(' ') + ' xxxx')
    await cyc.getByRole('button', { name: 'Vérifier' }).click()
    await expect(cyc.locator('.dictee-fix .d-ko')).toHaveCount(1)
    await page.screenshot({ path: `test-results/histoire-dictee-${theme}.png` })
    await cyc.getByRole('button', { name: 'Voir le texte' }).click()
    await expect(page.locator('.story-text')).toBeVisible()
  })

test('histoire pas encore lue sans son : le texte directement', async ({ page }) => {
  await fresh(page)
  await learnFirst(page, 230)
  await page.goto('/')
  await page.locator('.story-card').click()
  await expect(page.locator('.story-text')).toBeVisible()
  await expect(page.locator('.story-cycle')).toHaveCount(0)
})
