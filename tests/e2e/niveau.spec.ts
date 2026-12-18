import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'

// Mon niveau : bandeau sur l'accueil, volet détaillé, test éclair qui fait monter l'estimation.
const data = JSON.parse(readFileSync('public/data/niveau.json', 'utf-8')) as { bands: { words: string[] }[] }
const KNOWN = new Set(data.bands.slice(0, 3).flatMap((b) => b.words))
const vocab = JSON.parse(readFileSync('public/data/vocabulaire.json', 'utf-8')).items.map((i: { id: string }) => i.id) as string[]

async function seed(page: Page, ids: string[]) {
  await page.evaluate(async (ids) => {
    const at = new Date(2026, 11, 1, 19)
    await new Promise<void>((res, rej) => {
      const r = indexedDB.open('portugais-pt')
      r.onerror = () => rej(r.error)
      r.onsuccess = () => {
        const tx = r.result.transaction(['cards'], 'readwrite')
        for (const id of ids)
          tx.objectStore('cards').put({
            id,
            introducedAt: at,
            learnedAt: at,
            correct: 3,
            wrong: 0,
            fsrs: { due: new Date(2026, 11, 30), stability: 12, difficulty: 5, elapsed_days: 0, scheduled_days: 12, learning_steps: 0, reps: 3, lapses: 0, state: 2, last_review: at },
          })
        tx.oncomplete = () => res()
        tx.onerror = () => rej(tx.error)
      }
    })
  }, ids)
}

for (const scheme of ['light', 'dark'] as const)
  test(`mon niveau (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme })
    await page.clock.setFixedTime(new Date(2026, 11, 18, 10, 0, 0))
    await page.goto('/')
    await page.getByRole('button', { name: /Leçon du jour/ }).waitFor()
    await seed(page, vocab.slice(0, 140))
    await page.reload()
    const card = page.locator('.lvl-home:not(.placeholder)')
    await expect(card).toBeVisible()
    await expect(card).toContainText('Test éclair')
    await page.waitForTimeout(1300)
    await page.screenshot({ path: `test-results/niveau-accueil-${scheme}.png` })
    const before = await card.locator('.lvl-big').innerText()

    await card.click()
    await expect(page.locator('.lvl-hero')).toBeVisible()
    await page.waitForTimeout(1300)
    await page.screenshot({ path: `test-results/niveau-detail-avant-${scheme}.png` })

    await page.getByRole('button', { name: /Faire le test éclair/ }).click()
    await page.getByRole('button', { name: 'C’est parti' }).click()
    for (let i = 0; i < 68; i++) {
      const w = (await page.locator('.lvl-word').innerText()).trim()
      if (i === 20) await page.screenshot({ path: `test-results/niveau-test-${scheme}.png` })
      await page.getByRole('button', { name: KNOWN.has(w) ? 'Je connais' : 'Je ne sais pas' }).click()
    }
    await expect(page.locator('.lvl-result')).toContainText('2 000')
    await page.screenshot({ path: `test-results/niveau-resultat-${scheme}.png` })
    await page.getByRole('button', { name: 'Voir mon niveau' }).click()
    await expect(page.locator('.lvl-gauge').first()).toContainText('test éclair : 2 000')
    await page.waitForTimeout(1300)
    await page.screenshot({ path: `test-results/niveau-detail-apres-${scheme}.png`, fullPage: false })
    await page.locator('.lvl-sheet').evaluate((e) => e.scrollTo(0, 9999))
    await page.waitForTimeout(300)
    await page.screenshot({ path: `test-results/niveau-detail-bas-${scheme}.png` })
    await page.getByRole('button', { name: 'Fermer' }).click()
    await expect(card).not.toContainText('Test éclair')
    expect(before).toContain('A1')
    await expect(card.locator('.lvl-big')).not.toHaveText(before)
  })

test('didacticiel de Sardi : Mon niveau', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('fala.tutos.test', '1')
    localStorage.setItem('fala.tutos', JSON.stringify(['accueil']))
  })
  await page.goto('/')
  await expect(page.locator('.tuto-bubble, [class*="tuto"]').filter({ hasText: 'ton niveau de portugais' }).first()).toBeVisible({ timeout: 8000 })
  await page.screenshot({ path: 'test-results/niveau-didacticiel.png' })
})
