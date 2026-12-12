import { expect, test, type Page } from '@playwright/test'
import { playStep, playUntilDone } from './helpers'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    ;(window as unknown as { __FALA_TEST__: boolean }).__FALA_TEST__ = true
  })
})

/** Marque des verbes comme appris directement dans la base locale. */
async function learn(page: Page, ids: string[]) {
  // Attendre que l'app ait créé sa base : sinon on ouvre une base vide, sans table « cards ».
  await page.getByRole('button', { name: 'Verbes' }).waitFor()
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
    await expect(page.locator('.drill-prompt.phrase .who').or(page.locator('.vq'))).toBeVisible()
    const counter = page.getByText(/^\d+ \/ \d+$/)
    const at = await counter.textContent()
    if (await page.locator('.vq').isVisible()) {
      // « Réponds » : une question entendue, la réponse dite au micro (simulée ici).
      await expect(page.locator('.vq-question')).toBeVisible()
      await page.getByRole('button', { name: '(test) juste' }).click()
      await expect(page.locator('.mini-row .cell.target')).toBeVisible()
      await page.getByRole('button', { name: 'Continuer' }).click()
    } else {
      await expect(page.locator('.drill-prompt.phrase .who')).toHaveText(/…$/)
      await page.getByRole('button', { name: 'Voir la réponse' }).click()
      await expect(page.locator('.mini-row .cell.target')).toBeVisible()
      await page.locator('[data-correct="true"]').click()
    }
    await expect(counter.filter({ hasNotText: at! }).or(doneText)).toBeVisible()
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
  await page.getByRole('button', { name: 'Arrêter' }).click()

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
  // Puis le nouveau palier, déjà mélangé aux temps vus (vou fazer / estou a fazer + présent), à l'écrit.
  const back = page.getByRole('button', { name: 'Retour aux verbes' })
  const answers: string[] = []
  while (!(await back.isVisible().catch(() => false))) {
    const inp = page.locator('input[data-answer]')
    const ans = (await inp.getAttribute('data-answer'))!
    answers.push(ans)
    await inp.fill(ans)
    await page.getByRole('button', { name: 'Vérifier' }).click()
    await page.getByRole('button', { name: 'Continuer' }).click()
    await expect(page.locator('input[data-answer]').or(back)).toBeVisible()
  }
  const isNew = (a: string) => /^(vou|vais|vai|vamos|vão|estou|estás|está|estamos|estão) /.test(a)
  expect(answers.filter(isNew).length).toBeGreaterThanOrEqual(3)
  expect(answers.some((a) => !isNew(a))).toBe(true)
  await back.click()
  await expect(page.locator('.level.open')).toHaveCount(2)
})

test('leçon du jour : une question de verbe entendue, réponse au micro ou sans micro', async ({ page }) => {
  await page.goto('/')
  await learn(page, ['v.fazer', 'v.ir', 'v.comer'])
  await page.reload()
  await page.getByRole('button', { name: /^(Leçon du jour|Encore une leçon)/ }).click()
  let sawVerb = false
  for (let i = 0; i < 400; i++) {
    if (await page.getByRole('heading', { name: /terminée/ }).isVisible().catch(() => false)) break
    if (!sawVerb && (await page.locator('.vq').isVisible().catch(() => false))) {
      sawVerb = true
      // Forme jamais vue : la question est posée tout de suite, sans exemple avant.
      await expect(page.getByText('Nouvelle forme')).toBeVisible()
      await expect(page.getByRole('button', { name: 'Je ne comprends pas la question' })).toBeVisible()
      // Pas de micro : la même question, on choisit la forme dans la réponse écrite.
      await page.getByRole('button', { name: 'Je ne peux pas parler' }).click()
      await expect(page.getByText('Complète la réponse')).toBeVisible()
      await expect(page.locator('.pause-chip', { hasText: 'Sans micro' })).toBeVisible()
      await page.locator('.vq [data-correct="true"]').first().click()
      await expect(page.getByText('Exact !')).toBeVisible()
      await page.getByRole('button', { name: 'Continuer' }).click()
      continue
    }
    await playStep(page)
  }
  expect(sawVerb).toBe(true)
  await expect(page.getByRole('heading', { name: /terminée/ })).toBeVisible()
  // La forme est enregistrée dans les cartes de verbes : l'onglet Verbes la compte.
  const n = await page.evaluate(async () => {
    const db: IDBDatabase = await new Promise((res) => {
      const r = indexedDB.open('portugais-pt')
      r.onsuccess = () => res(r.result)
    })
    const all: { id: string }[] = await new Promise((res) => {
      const r = db.transaction('cards').objectStore('cards').getAll()
      r.onsuccess = () => res(r.result)
    })
    return all.filter((c) => /^v[bps]:/.test(c.id)).length
  })
  expect(n).toBeGreaterThanOrEqual(1)
})

test('écoute éclair : une minute, avant / maintenant / bientôt, et version sans son', async ({ page }) => {
  // Une voix pt-PT factice : sans elle, le navigateur de test n'a aucun son (la phrase serait déjà écrite).
  await page.addInitScript(() => {
    const voice = { lang: 'pt-PT', name: 'Joana', voiceURI: 'joana', default: true, localService: true }
    speechSynthesis.getVoices = () => [voice as unknown as SpeechSynthesisVoice]
    speechSynthesis.speak = (u: SpeechSynthesisUtterance) => void setTimeout(() => u.onend?.(new Event('end') as SpeechSynthesisEvent), 20)
  })
  await page.goto('/')
  await learn(page, ['v.fazer', 'v.ir', 'v.comer', 'v.falar'])
  await page.reload()
  await page.getByRole('button', { name: 'Verbes' }).click()
  await page.getByRole('button', { name: /Écoute éclair/ }).click()
  await expect(page.locator('.flash-timer')).toBeVisible()
  // Avec du son, la phrase n'est pas écrite avant la réponse : on l'écoute.
  await expect(page.locator('.flash .vq-text')).toHaveCount(0)
  // Voix lente à côté, et « Afficher la phrase » si c'est trop dur à l'oreille (moitié des points).
  await expect(page.locator('.flash').getByRole('button', { name: /^Écouter lentement : / })).toBeVisible()
  await page.getByRole('button', { name: /Afficher la phrase/ }).click()
  await expect(page.locator('.flash .vq-text')).toHaveText(/^(Eu|Ele|Nós) .+\.$/)
  await page.locator('.flash [data-correct="true"]').click()
  // On reste sur la question : les mots se touchent pour leur traduction, puis « Continuer ».
  await page.waitForTimeout(1600)
  await expect(page.locator('.flash .vq-text')).toBeVisible()
  await page.locator('.flash .vq-text .gw').first().click()
  await expect(page.locator('.flash .gloss-pop')).toBeVisible()
  // Chaque mot touché a une vraie traduction, le verbe conjugué compris (« fiz : j'ai fait »).
  const words = page.locator('.flash .vq-text .gw')
  await words.first().click()
  for (let i = 0; i < (await words.count()); i++) {
    await words.nth(i).click()
    await expect(page.locator('.flash .gloss-pop')).toBeVisible()
    await expect(page.locator('.flash .gloss-pop')).not.toContainText(' : —')
    if (i === 1) await page.screenshot({ path: 'test-results/eclair-verbe-traduit.png' })
    await words.nth(i).click()
  }
  await page.screenshot({ path: 'test-results/eclair-reponse.png' })
  await page.getByRole('button', { name: 'Continuer' }).click()
  await expect(page.locator('.flash .vq-text')).toHaveCount(0)
  for (let i = 0; i < 3; i++) {
    await page.locator('.flash [data-correct="true"]').click()
    await page.getByRole('button', { name: 'Continuer' }).click()
  }
  await page.getByRole('button', { name: 'Je ne peux pas écouter' }).click()
  await expect(page.locator('.flash .vq-text')).toHaveText(/^(Eu|Ele|Nós) .+\.$/)
  await page.locator('.flash [data-correct="true"]').click()
  await page.getByRole('button', { name: 'Arrêter' }).click()
})

test('fin de séance : plus de phrases de verbes', async ({ page }) => {
  await page.goto('/')
  await learn(page, ['v.fazer', 'v.ir'])
  await page.reload()
  await page.getByRole('button', { name: /^(Leçon du jour|Encore une leçon)/ }).click()
  await playUntilDone(page)
  await expect(page.getByRole('heading', { name: /terminée/ })).toBeVisible()
  await expect(page.getByText('Verbes du jour')).toHaveCount(0)
})
