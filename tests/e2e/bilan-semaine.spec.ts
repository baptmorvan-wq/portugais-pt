import { expect, test, type Page } from '@playwright/test'

// Bilan de la semaine : carte sur l'accueil le lundi, écran avec mots retenus, mots qui résistent et conseil de Sardi.
const RETENUS = ['v.fazer', 'v.querer', 'v.poder', 'v.tentar', 'v.esperar', 'v.trazer', 'v.levar', 'v.deixar', 'v.esquecer', 'a.cansado']
const RESISTENT = ['v.conseguir', 'v.lembrarse', 'e.naotenhoacerteza']

async function seedWeek(page: Page) {
  await page.evaluate(
    async ({ ok, ko }) => {
      const at = (d: number, h = 19) => new Date(2026, 11, d, h, 0, 0)
      const key = (d: number) => `2026-12-${String(d).padStart(2, '0')}`
      const card = (id: string, learned: number) => ({
        id,
        introducedAt: at(learned),
        learnedAt: at(learned),
        correct: 3,
        wrong: 0,
        fsrs: { due: at(20, 9), stability: 6, difficulty: 5, elapsed_days: 0, scheduled_days: 6, learning_steps: 0, reps: 3, lapses: 0, state: 2, last_review: at(12) },
      })
      await new Promise<void>((res, rej) => {
        const r = indexedDB.open('portugais-pt')
        r.onerror = () => rej(r.error)
        r.onsuccess = () => {
          const tx = r.result.transaction(['cards', 'logs', 'days'], 'readwrite')
          const logs = tx.objectStore('logs')
          ok.forEach((id, i) => {
            const learned = i < 4 ? 1 + i : 8 + (i % 3)
            tx.objectStore('cards').put(card(id, learned))
            logs.add({ itemId: id, at: at(learned), exercise: 'pt2fr', correct: true, ms: 2000 })
            logs.add({ itemId: id, at: at(Math.max(learned, 7) + 2, 9), exercise: 'fr2pt', correct: true, ms: 2500 })
          })
          ko.forEach((id, i) => {
            tx.objectStore('cards').put(card(id, 8))
            logs.add({ itemId: id, at: at(8), exercise: 'pt2fr', correct: true, ms: 2000 })
            for (let k = 0; k < 2 + (i === 0 ? 2 : 0); k++) logs.add({ itemId: id, at: at(9 + k, 9), exercise: 'type', correct: false, ms: 6000, given: 'x' })
          })
          for (const d of [8, 9, 10, 11, 13]) tx.objectStore('days').put({ day: key(d), learned: 2, reviewed: 5, correct: 8, wrong: 2, lessons: 1 })
          tx.oncomplete = () => res()
          tx.onerror = () => rej(tx.error)
        }
      })
    },
    { ok: RETENUS, ko: RESISTENT },
  )
}

for (const scheme of ['light', 'dark'] as const)
  test(`bilan de la semaine (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme })
    await page.clock.setFixedTime(new Date(2026, 11, 14, 10, 0, 0))
    await page.goto('/')
    await page.getByRole('button', { name: /Leçon du jour/ }).waitFor()
    await expect(page.locator('.wk-home')).toHaveCount(0)
    await seedWeek(page)
    await page.reload()
    const card = page.locator('.wk-home')
    await expect(card).toBeVisible()
    await page.waitForTimeout(600)
    await page.screenshot({ path: `test-results/bilan-accueil-${scheme}.png` })
    await card.click()

    await expect(page.getByRole('heading', { name: 'Ta semaine' })).toBeVisible()
    await expect(page.locator('.wk-nav b')).toHaveText('7 – 13 déc.')
    await expect(page.locator('.wk-day.on')).toHaveCount(5)
    await expect(page.locator('.wk-kpi.sun b')).toHaveText('5/7')
    await expect(page.locator('.retained .wk-count')).toHaveText(String(RETENUS.length))
    await expect(page.locator('.resisting .wk-count')).toHaveText(String(RESISTENT.length))
    await expect(page.locator('.wk-list li').first()).toContainText('conseguir')
    await expect(page.locator('.wk-bubble p')).toContainText('résistent')
    await page.waitForTimeout(900)
    await page.screenshot({ path: `test-results/bilan-semaine-${scheme}.png`, fullPage: true })

    // Semaine d'avant, puis retour.
    await page.getByRole('button', { name: 'Semaine d’avant' }).click()
    await expect(page.locator('.wk-nav b')).toHaveText('30 nov. – 6 déc.')
    await page.getByRole('button', { name: 'Semaine d’après' }).click()

    // Les retravailler : une séance sur ces mots.
    await page.getByRole('button', { name: 'Les retravailler' }).click()
    await expect(page.getByRole('heading', { name: 'Ta semaine' })).toHaveCount(0)
    await expect(page.locator('.tabbar')).toHaveCount(0)
  })

test('la carte disparaît une fois le bilan ouvert', async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 11, 14, 10, 0, 0))
  await page.goto('/')
  await page.getByRole('button', { name: /Leçon du jour/ }).waitFor()
  await seedWeek(page)
  await page.reload()
  await page.locator('.wk-home').click()
  await page.getByRole('button', { name: 'Retour à l’accueil' }).click()
  await page.getByRole('button', { name: /Leçon/ }).first().waitFor()
  await expect(page.locator('.wk-home')).toHaveCount(0)
  // Toujours accessible depuis l'accueil.
  await expect(page.getByRole('button', { name: 'Bilan de la semaine' })).toBeVisible()
})
