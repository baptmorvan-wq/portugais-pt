import { expect, test, type Page } from '@playwright/test'
import { playStep } from './helpers'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    ;(window as unknown as { __FALA_TEST__: boolean }).__FALA_TEST__ = true
    const voice = { lang: 'pt-PT', name: 'Joana', voiceURI: 'joana', default: true, localService: true }
    speechSynthesis.getVoices = () => [voice as unknown as SpeechSynthesisVoice]
    speechSynthesis.speak = (u: SpeechSynthesisUtterance) => void setTimeout(() => u.onend?.(new Event('end') as SpeechSynthesisEvent), 20)
  })
})

/** Tout le vocabulaire appris et solide (stabilité 30 j) : histoires à ≥ 95 %, sprint possible. */
async function learnAll(page: Page, turn: number) {
  await page.getByRole('button', { name: 'Conjugaison' }).waitFor()
  await page.evaluate(async (turn) => {
    localStorage.setItem('fala.strandTurn', String(turn))
    localStorage.setItem('fala.goalTurn', '1') // leçon Mots ou Révision : le volet du jour y est
    // Leçon Écoute déjà faite aujourd'hui : on teste le volet d'une leçon ordinaire.
    localStorage.setItem('fala.listenDay', new Date().toLocaleDateString('sv-SE'))
    const vocab: { items: { id: string }[] } = await (await fetch('data/vocabulaire.json')).json()
    const db: IDBDatabase = await new Promise((res, rej) => {
      const r = indexedDB.open('portugais-pt')
      r.onsuccess = () => res(r.result)
      r.onerror = () => rej(r.error)
    })
    const tx = db.transaction('cards', 'readwrite')
    const now = new Date()
    const learned = new Date(Date.now() - 40 * 864e5)
    const due = new Date(Date.now() + 20 * 864e5)
    for (const { id } of vocab.items)
      tx.objectStore('cards').put({
        id,
        fsrs: { due, stability: 30, difficulty: 5, elapsed_days: 0, scheduled_days: 20, learning_steps: 0, reps: 4, lapses: 0, state: 2, last_review: now },
        introducedAt: learned,
        learnedAt: learned,
        correct: 4,
        wrong: 0,
        lastCorrect: true,
      })
    await new Promise((res) => (tx.oncomplete = res))
    db.close()
  }, turn)
  await page.reload()
}

async function reach(page: Page, sel: string) {
  await page.getByRole('button', { name: /^(Leçon du jour|Encore une leçon)/ }).click()
  const block = page.locator(sel)
  // Laisse l'écran suivant s'afficher avant de jouer : le bloc peut arriver juste après une réponse.
  for (let i = 0; i < 300 && !(await block.waitFor({ timeout: 600 }).then(() => true, () => false)); i++) await playStep(page)
  await expect(block).toBeVisible()
  return block
}

for (const theme of ['light', 'dark'] as const) {
  test(`volet du jour : écouter une histoire (${theme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme })
    await page.goto('/')
    await learnAll(page, 0)
    const b = await reach(page, '.listen')
    await expect(b.getByText('Écoute, puis choisis le sens.')).toBeVisible()
    await expect(b.locator('.listen-choices .choice')).toHaveCount(3)
    await expect(b.locator('.vq-text')).toHaveCount(0)
    await page.screenshot({ path: `test-results/volet-ecoute-question-${theme}.png` })
    await b.locator('[data-correct="true"]').click()
    await expect(b.locator('.vq-text')).toBeVisible()
    await page.waitForTimeout(300)
    await page.screenshot({ path: `test-results/volet-ecoute-reponse-${theme}.png` })
    await b.getByRole('button', { name: 'Continuer' }).click()
    await expect(b.getByText('2 / 2')).toBeVisible()
    await b.getByRole('button', { name: 'Je ne peux pas écouter' }).click()
    await expect(b.getByText('Que veut dire cette phrase ?')).toBeVisible()
    await expect(b.locator('.vq-text')).toBeVisible()
    await page.screenshot({ path: `test-results/volet-ecoute-sans-son-${theme}.png` })
    await b.locator('[data-correct="true"]').click()
    await b.getByRole('button', { name: 'Continuer' }).click()
    await expect(b).toHaveCount(0)
  })

  test(`volet du jour : sprint de mots (${theme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme })
    await page.goto('/')
    await learnAll(page, 2)
    const b = await reach(page, '.sprint')
    await page.screenshot({ path: `test-results/volet-sprint-depart-${theme}.png` })
    await b.getByRole('button', { name: 'C’est parti' }).click()
    await expect(b.locator('.sprint-word')).toBeVisible()
    await expect(b.locator('.sprint-choices .choice')).toHaveCount(2)
    await page.screenshot({ path: `test-results/volet-sprint-${theme}.png` })
    for (let k = 0; k < 3; k++) {
      await b.locator('[data-correct="true"]').click().catch(() => undefined)
      await page.waitForTimeout(500)
    }
    await expect(b.getByText(/mots? reconnus?/)).toBeVisible({ timeout: 8000 })
    await page.screenshot({ path: `test-results/volet-sprint-fin-${theme}.png` })
    await b.getByRole('button', { name: 'Continuer' }).click()
    await expect(b).toHaveCount(0)
  })
}

test('écouter une histoire : le texte s’efface au fil des réussites', async ({ page }) => {
  await page.goto('/')
  await learnAll(page, 0)
  await page.evaluate(() => localStorage.setItem('fala.listenOk', '6'))
  const b = await reach(page, '.listen')
  await b.getByRole('button', { name: /Afficher les mots-clés/ }).click()
  await expect(b.locator('.listen-keys')).toContainText('…')
  await page.screenshot({ path: 'test-results/volet-ecoute-mots-cles.png' })
  await page.evaluate(() => localStorage.setItem('fala.listenOk', '15'))
  await b.locator('[data-correct="true"]').click()
  await b.getByRole('button', { name: 'Continuer' }).click()
  // Le niveau d'aide est fixé pour tout le bloc : il change à la leçon suivante.
  await expect(b.getByRole('button', { name: /Afficher les mots-clés/ })).toBeVisible()
})
