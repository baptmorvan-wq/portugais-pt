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

test('section Verbes : paliers, entraînement en phrases, ouverture d’un palier', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Verbes' }).click()
  await expect(page.getByText('Apprends d’abord quelques verbes')).toBeVisible()

  await learn(page, ['v.fazer', 'v.por', 'v.querer', 'v.comer'])
  await page.reload()
  await page.getByRole('button', { name: 'Verbes' }).click()
  await expect(page.locator('.level.open')).toHaveCount(1)
  await expect(page.locator('.level.next')).toContainText('Bientôt et en ce moment')

  // Fiche d'un verbe : formes clés, famille, tables avec subjonctifs repliés.
  await page.locator('.verb-item', { hasText: 'fazer' }).first().click()
  await expect(page.getByText('Famille « prétérit fort »')).toBeVisible()
  await expect(page.locator('.conj-row.irr', { hasText: 'fiz' }).first()).toBeVisible()
  await page.getByText('Subjonctifs et impératif').click()
  await expect(page.getByText('faça', { exact: true }).first()).toBeVisible()
  await page.getByRole('button', { name: '← Verbes' }).click()

  // Oral : un repère de temps, dire, révéler, s'auto-noter.
  await page.getByRole('button', { name: /^S’entraîner/ }).click()
  // Phrases (ou questions « Réponds »), parfois suivies de « Change une chose ».
  const doneText = page.getByText('phrases réussies')
  let n = 0
  while (!(await doneText.isVisible().catch(() => false))) {
    await expect(page.locator('.drill-prompt.phrase .who')).toHaveText(/…$|\?$/)
    await page.getByRole('button', { name: 'Voir la réponse' }).click()
    await expect(page.locator('.mini-row .cell.target')).toBeVisible()
    await page.locator('[data-correct="true"]').click()
    await expect(page.getByRole('button', { name: 'Voir la réponse' }).or(doneText)).toBeVisible()
    n++
  }
  expect(n).toBeGreaterThanOrEqual(10)
  await expect(page.getByText(`${n} / ${n}`)).toBeVisible()
  await page.getByRole('button', { name: 'Retour aux verbes' }).click()

  // Écrit : une erreur donne un indice sans la réponse, puis on corrige.
  await page.getByRole('button', { name: 'Répondre en écrivant' }).click()
  await page.getByRole('button', { name: /^S’entraîner/ }).click()
  const input = page.locator('input[data-answer]')
  const answer = (await input.getAttribute('data-answer'))!
  await input.fill('zzz')
  await page.getByRole('button', { name: 'Vérifier' }).click()
  await expect(page.locator('.drill-hint')).toContainText('Réessaie')
  await input.fill(answer)
  await page.getByRole('button', { name: 'Vérifier' }).click()
  await expect(page.getByText('Corrigé tout seul : bravo.')).toBeVisible()
  await page.getByRole('button', { name: 'Continuer' }).click()
  await expect(page.getByText(/^2 \/ 1[01]$/)).toBeVisible()
  await page.getByRole('button', { name: '✕ Arrêter' }).click()

  // Palier suivant : ouvert quand assez de formes sont solides (ici, on le force).
  await page.evaluate(async () => {
    const db: IDBDatabase = await new Promise((res) => {
      const r = indexedDB.open('portugais-pt')
      r.onsuccess = () => res(r.result)
    })
    const store = db.transaction('cards', 'readwrite').objectStore('cards')
    const all: { id: string; correct: number; lastCorrect?: boolean }[] = await new Promise((res) => {
      const r = store.getAll()
      r.onsuccess = () => res(r.result)
    })
    const tx = db.transaction('cards', 'readwrite')
    for (const c of all.filter((c) => /^v[bp]:/.test(c.id))) tx.objectStore('cards').put({ ...c, correct: 2, lastCorrect: true })
    await new Promise((r) => (tx.oncomplete = r))
  })
  await page.reload()
  await page.getByRole('button', { name: 'Verbes' }).click()
  await page.getByRole('button', { name: 'Découvrir', exact: true }).click()
  for (let i = 0; i < 4; i++) {
    await page.locator('[data-correct="true"]').click()
    await page.getByRole('button', { name: 'Continuer' }).click()
  }
  // Puis le palier seul, à l'écrit : vou fazer / estou a fazer.
  const back = page.getByRole('button', { name: 'Retour aux verbes' })
  while (!(await back.isVisible().catch(() => false))) {
    const inp = page.locator('input[data-answer]')
    const ans = (await inp.getAttribute('data-answer'))!
    // Le palier seul (une variante « Change une chose » peut ramener un temps déjà vu).
    if (!(await page.locator('.drill-twist').isVisible())) expect(ans).toMatch(/^(vou|vais|vai|vamos|vão|estou|estás|está|estamos|estão) /)
    await inp.fill(ans)
    await page.getByRole('button', { name: 'Vérifier' }).click()
    await page.getByRole('button', { name: 'Continuer' }).click()
    await expect(page.locator('input[data-answer]').or(back)).toBeVisible()
  }
  await back.click()
  await expect(page.locator('.level.open')).toHaveCount(2)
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
  expect(cue).toMatch(/…$|\?$/)
  expect(cue).not.toMatch(/présent|passé|imparfait/i)
  // Écrit : la phrase à trous, puis la phrase entière au corrigé.
  await page.getByRole('button', { name: 'Répondre en écrivant' }).click()
  await expect(page.locator('.drill-blank .blank')).toBeVisible()
  let k = 0
  while (await daily.isVisible().catch(() => false)) {
    const input = page.locator('input[data-answer]')
    await input.fill((await input.getAttribute('data-answer'))!)
    await page.getByRole('button', { name: 'Vérifier' }).click()
    await expect(page.locator('.drill-answer.phrase')).toBeVisible()
    await page.getByRole('button', { name: 'Continuer' }).click()
    await expect(page.locator('input[data-answer]').or(page.getByRole('heading', { name: /terminée/ }))).toBeVisible()
    k++
  }
  expect(k).toBeGreaterThanOrEqual(5)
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
  const before = await verbCards()
  expect(before).toBeGreaterThanOrEqual(5)
  // Deuxième séance le même jour : plus de verbes.
  await page.getByRole('button', { name: 'Retour à l’accueil' }).click()
  await page.getByRole('button', { name: /^(Commencer|Continuer) l’arrêt/ }).click()
  await playUntilDone(page)
  expect(await verbCards()).toBe(before)
})
