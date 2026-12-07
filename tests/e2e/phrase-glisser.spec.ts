import { expect, test, type Locator, type Page } from '@playwright/test'
import { playStep } from './helpers'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    ;(window as unknown as { __FALA_TEST__: boolean }).__FALA_TEST__ = true
    // « Construire la phrase » est devenu rare : on le force pour ce test.
    ;(window as unknown as { __FALA_FORCE_EX__: string }).__FALA_FORCE_EX__ = 'order'
  })
})

/** Joue la séance jusqu'à tomber sur « Construire la phrase ». */
async function reachOrder(page: Page) {
  const line = page.locator('.answer-line[data-answer]')
  for (let n = 0; n < 6; n++) {
    await page.goto('/')
    await page.evaluate(() => indexedDB.databases().then((dbs) => Promise.all(dbs.map((d) => indexedDB.deleteDatabase(d.name!)))))
    await page.goto('/')
    await page.getByRole('button', { name: /mots$/ }).first().click()
    for (let i = 0; i < 300; i++) {
      // Une phrase pas encore corrigée (playStep peut en avoir résolu une juste avant).
      if ((await line.count()) && !(await page.locator('.sheet').count())) return line
      const k = await playStep(page)
      if (k === 'done') break
    }
  }
  throw new Error('Aucun exercice « Construire la phrase » rencontré')
}

/** Glisse une tuile au doigt (souris pas à pas) jusqu'à un point. */
async function dragTo(page: Page, from: Locator, x: number, y: number) {
  const b = (await from.boundingBox())!
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2)
  await page.mouse.down()
  const steps = 12
  const sx = b.x + b.width / 2
  const sy = b.y + b.height / 2
  for (let s = 1; s <= steps; s++) {
    await page.mouse.move(sx + ((x - sx) * s) / steps, sy + ((y - sy) * s) / steps)
    await page.waitForTimeout(16)
  }
  await page.waitForTimeout(80)
  await page.mouse.move(x, y)
  await page.waitForTimeout(60)
  await page.mouse.up()
  await page.waitForTimeout(400)
}

const lineWords = (page: Page) => page.locator('.answer-line .tile:not(.tile-slot)').allTextContents()

test('construire la phrase : insérer un mot oublié au début, puis réordonner au doigt', async ({ page }) => {
  const line = await reachOrder(page)
  const words = (await line.getAttribute('data-answer'))!.split(' ')
  expect(words.length).toBeGreaterThan(2)
  const bank = (w: string) => page.locator('.tiles .tile:not(.used)', { hasText: new RegExp(`^${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`) }).first()

  // On oublie le premier mot : tous les autres sont ajoutés d'un simple toucher (à la fin).
  for (const w of words.slice(1)) await bank(w).click()
  await expect.poll(() => lineWords(page)).toEqual(words.slice(1))
  await page.screenshot({ path: 'test-results/glisser-1-oubli.png' })

  // On glisse le mot oublié tout au début, à gauche du premier mot placé.
  const firstPlaced = page.locator('.answer-line .tile').first()
  const fb = (await firstPlaced.boundingBox())!
  await dragTo(page, bank(words[0]), fb.x + 4, fb.y + fb.height / 2)
  await expect.poll(() => lineWords(page)).toEqual(words)
  await page.screenshot({ path: 'test-results/glisser-2-insere.png' })

  // Réordonner : on glisse le dernier mot en tête, puis on le remet à la fin.
  const last = page.locator('.answer-line .tile').last()
  const lb = (await page.locator('.answer-line .tile').first().boundingBox())!
  await dragTo(page, last, lb.x + 4, lb.y + lb.height / 2)
  const moved = [words[words.length - 1], ...words.slice(0, -1)]
  await expect.poll(() => lineWords(page)).toEqual(moved)
  const end = (await page.locator('.answer-line').boundingBox())!
  const lastTile = (await page.locator('.answer-line .tile').last().boundingBox())!
  await dragTo(page, page.locator('.answer-line .tile').first(), Math.min(lastTile.x + lastTile.width + 20, end.x + end.width - 4), lastTile.y + lastTile.height / 2)
  await expect.poll(() => lineWords(page)).toEqual(words)

  // Glisser un mot hors de la phrase le rend à la réserve.
  const second = page.locator('.answer-line .tile').nth(1)
  const tilesBox = (await page.locator('.tiles').boundingBox())!
  await dragTo(page, second, tilesBox.x + tilesBox.width / 2, tilesBox.y + tilesBox.height + 30)
  await expect.poll(() => lineWords(page)).toEqual([words[0], ...words.slice(2)])
  // Un toucher sur un mot de la phrase le retire aussi ; un toucher en réserve l'ajoute à la fin.
  await page.locator('.answer-line .tile').first().click()
  await expect.poll(() => lineWords(page)).toEqual(words.slice(2))
  // Puis on remet les deux mots manquants au bon endroit en les glissant.
  await page.waitForTimeout(400)
  const f2 = (await page.locator('.answer-line .tile').first().boundingBox())!
  await dragTo(page, bank(words[1]), f2.x + 4, f2.y + f2.height / 2)
  const f3 = (await page.locator('.answer-line .tile').first().boundingBox())!
  await dragTo(page, bank(words[0]), f3.x + 4, f3.y + f3.height / 2)
  await expect.poll(() => lineWords(page)).toEqual(words)

  await page.getByRole('button', { name: 'Vérifier' }).click()
  await expect(page.locator('.sheet')).toBeVisible()
  await expect(page.locator('.sheet')).not.toContainText(/Pas tout à fait|Presque/)
})

test('au doigt (écran tactile) : le mot oublié se glisse en tête de phrase', async ({ page }) => {
  const line = await reachOrder(page)
  const words = (await line.getAttribute('data-answer'))!.split(' ')
  const bank = (w: string) => page.locator('.tiles .tile:not(.used)', { hasText: new RegExp(`^${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`) }).first()
  for (const w of words.slice(1)) await bank(w).click()
  await page.waitForTimeout(500)
  const cdp = await page.context().newCDPSession(page)
  const b = (await bank(words[0]).boundingBox())!
  const t = (await page.locator('.answer-line .tile').first().boundingBox())!
  const pts = (x: number, y: number) => [{ x, y, id: 1 }]
  const sx = b.x + b.width / 2, sy = b.y + b.height / 2, ex = t.x + 6, ey = t.y + t.height / 2
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pts(sx, sy) })
  for (let s = 1; s <= 20; s++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pts(sx + (ex - sx) * s / 20, sy + (ey - sy) * s / 20) })
    await page.waitForTimeout(16)
  }
  await page.waitForTimeout(350)
  await page.screenshot({ path: 'test-results/touch-survol.png' })
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await page.waitForTimeout(500)
  await page.screenshot({ path: 'test-results/touch-fin.png' })
  await expect.poll(() => page.locator('.answer-line .tile').allTextContents()).toEqual(words)
})
