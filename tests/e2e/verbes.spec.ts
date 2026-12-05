import { expect, test, type Page } from '@playwright/test'
import { playStep, playUntilDone } from './helpers'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    ;(window as unknown as { __FALA_TEST__: boolean }).__FALA_TEST__ = true
  })
})

/** Marque des verbes comme appris directement dans la base locale. */
async function learn(page: Page, ids: string[]) {
  await page.evaluate(async (ids) => {
    const db: IDBDatabase = await new Promise((res, rej) => {
      const r = indexedDB.open('portugais-pt')
      r.onsuccess = () => res(r.result)
      r.onerror = () => rej(r.error)
    })
    const tx = db.transaction('cards', 'readwrite')
    const now = new Date()
    const due = new Date(Date.now() + 5 * 864e5)
    for (const id of ids)
      tx.objectStore('cards').put({
        id,
        fsrs: { due, stability: 5, difficulty: 5, elapsed_days: 0, scheduled_days: 5, learning_steps: 0, reps: 1, lapses: 0, state: 2, last_review: now },
        introducedAt: now,
        learnedAt: now,
        correct: 1,
        wrong: 0,
      })
    await new Promise((res) => (tx.oncomplete = res))
    db.close()
  }, ids)
}

test('section Verbes : tables reliées, puis entraînement oral et écrit', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Verbes' }).click()
  await expect(page.getByText('Apprends d’abord quelques verbes')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Trois ponts entre les temps' })).toBeVisible()

  await learn(page, ['v.fazer', 'v.por', 'v.querer'])
  await page.reload()
  await page.getByRole('button', { name: 'Verbes' }).click()
  await expect(page.getByText('3 verbes connus')).toBeVisible()

  // Fiche d'un verbe : formes clés, famille, tables avec subjonctifs repliés.
  await page.locator('.verb-item', { hasText: 'fazer' }).first().click()
  await expect(page.getByText('Famille « prétérit fort »')).toBeVisible()
  await expect(page.locator('.conj-row.irr', { hasText: 'fiz' }).first()).toBeVisible()
  await page.getByText('Subjonctifs et impératif').click()
  await expect(page.getByText('faça', { exact: true }).first()).toBeVisible()
  await page.getByRole('button', { name: '← Verbes' }).click()

  // Oral : dire, révéler, s'auto-noter.
  await page.getByRole('button', { name: /^Commencer \(/ }).click()
  for (let i = 0; i < 10; i++) {
    await page.getByRole('button', { name: 'Voir la réponse' }).click()
    await expect(page.locator('.mini-row .cell.target')).toBeVisible()
    await page.locator('[data-correct="true"]').click()
  }
  await expect(page.getByText('10 / 10')).toBeVisible()
  await page.getByRole('button', { name: 'Retour aux verbes' }).click()

  // Écrit : une erreur de personne donne un indice sans la réponse, puis on corrige.
  await page.getByRole('button', { name: /en l’écrivant/ }).click()
  await page.getByRole('button', { name: /^Commencer \(/ }).click()
  const input = page.locator('input[data-answer]')
  const answer = (await input.getAttribute('data-answer'))!
  await input.fill('zzz')
  await page.getByRole('button', { name: 'Vérifier' }).click()
  await expect(page.locator('.drill-hint')).toContainText('Réessaie')
  await input.fill(answer)
  await page.getByRole('button', { name: 'Vérifier' }).click()
  await expect(page.getByText('Corrigé tout seul : bravo.')).toBeVisible()
  await page.getByRole('button', { name: 'Continuer' }).click()
  await expect(page.getByText('2 / 10')).toBeVisible()
})

test('fin de séance : phrases de verbes du jour, une fois par jour', async ({ page }) => {
  await page.goto('/')
  await learn(page, ['v.fazer', 'v.ir'])
  await page.reload()
  await page.getByRole('button', { name: /^(Commencer|Continuer) l’arrêt/ }).click()
  // On joue la séance jusqu'aux verbes du jour.
  const daily = page.getByText('Verbes du jour')
  for (let i = 0; i < 400 && !(await daily.isVisible().catch(() => false)); i++) await playStep(page)
  await expect(daily).toBeVisible()
  // Indice = un repère de temps et une personne, jamais le nom du temps.
  const cue = (await page.locator('.drill-prompt.phrase .who').textContent())!
  expect(cue).toMatch(/…$/)
  expect(cue).not.toMatch(/présent|passé|imparfait/i)
  // Écrit : la phrase à trous, puis la phrase entière au corrigé.
  await page.getByRole('button', { name: 'Répondre en écrivant' }).click()
  await expect(page.locator('.drill-blank .blank')).toBeVisible()
  for (let i = 0; i < 5; i++) {
    const input = page.locator('input[data-answer]')
    await input.fill((await input.getAttribute('data-answer'))!)
    await page.getByRole('button', { name: 'Vérifier' }).click()
    await expect(page.locator('.drill-answer.phrase')).toBeVisible()
    await page.getByRole('button', { name: 'Continuer' }).click()
  }
  await playUntilDone(page)
  const verbCards = () => page.evaluate(async () => {
    const db: IDBDatabase = await new Promise((res) => {
      const r = indexedDB.open('portugais-pt')
      r.onsuccess = () => res(r.result)
    })
    const keys: string[] = await new Promise((res) => {
      const r = db.transaction('cards').objectStore('cards').getAllKeys()
      r.onsuccess = () => res(r.result as string[])
    })
    return keys.filter((k) => /^v[bp]:/.test(k)).length
  })
  expect(await verbCards()).toBe(5)
  // Deuxième séance le même jour : plus de verbes.
  await page.getByRole('button', { name: 'Retour à l’accueil' }).click()
  await page.getByRole('button', { name: /^(Commencer|Continuer) l’arrêt/ }).click()
  await playUntilDone(page)
  expect(await verbCards()).toBe(5)
})
