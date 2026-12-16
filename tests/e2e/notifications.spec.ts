import { expect, test } from '@playwright/test'

// Grande bannière du soir : à partir de 22 h, leçon du jour pas faite, Sardi fâchée et compte à rebours.
async function seedStreak(page: import('@playwright/test').Page, days: number) {
  await page.evaluate(async (n) => {
    const key = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    await new Promise<void>((res, rej) => {
      const r = indexedDB.open('portugais-pt')
      r.onerror = () => rej(r.error)
      r.onsuccess = () => {
        const tx = r.result.transaction(['days'], 'readwrite')
        for (let i = 1; i <= n; i++) {
          const d = new Date()
          d.setDate(d.getDate() - i)
          tx.objectStore('days').put({ day: key(d), learned: 3, reviewed: 5, correct: 8, wrong: 1, lessons: 1 })
        }
        tx.oncomplete = () => res()
        tx.onerror = () => rej(tx.error)
      }
    })
  }, days)
}

for (const scheme of ['light', 'dark'] as const)
  test(`dernière chance à 22 h 30 (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme })
    await page.clock.setFixedTime(new Date(2026, 11, 16, 22, 30, 0))
    await page.goto('/')
    await page.getByRole('button', { name: /Leçon du jour/ }).waitFor()
    await seedStreak(page, 4)
    await page.reload()
    const banner = page.locator('.last-chance')
    await expect(banner).toBeVisible()
    await expect(banner).toContainText('1:30:00')
    await expect(banner).toContainText('Dernière chance pour ta série')
    await expect(banner.locator('.lc-streak')).toHaveText('!4')
    await page.waitForTimeout(700)
    await page.screenshot({ path: `test-results/derniere-chance-${scheme}.png` })
    // L'image de Sardi fâchée jointe aux notifications : le même dessin.
    await banner.getByRole('button', { name: 'Sauver ma série' }).click()
    await expect(page.locator('.last-chance')).toHaveCount(0)
  })

test('pas de bannière avant 22 h', async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 11, 16, 21, 50, 0))
  await page.goto('/')
  await page.getByRole('button', { name: /Leçon du jour/ }).waitFor()
  await expect(page.locator('.last-chance')).toHaveCount(0)
})
