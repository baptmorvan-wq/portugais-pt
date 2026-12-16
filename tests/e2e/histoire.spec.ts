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
