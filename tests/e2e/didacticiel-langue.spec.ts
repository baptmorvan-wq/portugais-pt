import { expect, test, type Page } from '@playwright/test'
import { playStep } from './helpers'
import { TUTORIALS } from '../../src/core/tutorials'

// Didacticiels des nouveautés « toute la langue » : on ne garde que ceux qu'on teste.
function only(page: Page, ids: string[]) {
  const seen = TUTORIALS.map((t) => t.id).filter((id) => !ids.includes(id))
  return page.addInitScript((seen) => {
    ;(window as unknown as { __FALA_TEST__: boolean }).__FALA_TEST__ = true
    localStorage.setItem('fala.tutos.test', '1')
    if (!sessionStorage.getItem('seeded')) {
      localStorage.setItem('fala.tutos', JSON.stringify(seen))
      sessionStorage.setItem('seeded', '1')
    }
    const voice = { lang: 'pt-PT', name: 'Joana', voiceURI: 'joana', default: true, localService: true }
    speechSynthesis.getVoices = () => [voice as unknown as SpeechSynthesisVoice]
    speechSynthesis.speak = (u: SpeechSynthesisUtterance) => void setTimeout(() => u.onend?.(new Event('end') as SpeechSynthesisEvent), 20)
  }, seen)
}

const bubble = (page: Page) => page.getByRole('dialog', { name: 'Sardi te guide' })

async function learn(page: Page, n: number, turn = 0) {
  await page.getByRole('button', { name: 'Conjugaison' }).waitFor()
  await page.evaluate(
    async ([n, turn]) => {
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
      const learned = new Date(Date.now() - 40 * 864e5)
      const due = new Date(Date.now() + 20 * 864e5)
      for (const { id } of vocab.items.slice(0, n))
        tx.objectStore('cards').put({
          id,
          fsrs: { due, stability: 30, difficulty: 5, elapsed_days: 0, scheduled_days: 20, learning_steps: 0, reps: 4, lapses: 0, state: 2, last_review: new Date() },
          introducedAt: learned,
          learnedAt: learned,
          correct: 4,
          wrong: 0,
          lastCorrect: true,
        })
      await new Promise((res) => (tx.oncomplete = res))
      db.close()
    },
    [n, turn] as const,
  )
  await page.reload()
}

test('sprint de mots : Sardi explique, puis l’élève touche « C’est parti »', async ({ page }) => {
  await only(page, ['volet-sprint'])
  await page.goto('/')
  await learn(page, 5000, 2)
  await page.getByRole('button', { name: /^(Leçon du jour|Encore une leçon)/ }).click()
  const block = page.locator('.sprint')
  // Laisse l'écran suivant s'afficher avant de jouer : le bloc peut arriver juste après une réponse.
  for (let i = 0; i < 300 && !(await block.waitFor({ timeout: 600 }).then(() => true, () => false)); i++) await playStep(page)
  await expect(bubble(page)).toContainText('30 secondes', { timeout: 10000 })
  await page.waitForTimeout(3500)
  await page.screenshot({ path: 'test-results/didacticiel-sprint.png' })
  await bubble(page).getByRole('button', { name: 'Suivant' }).click()
  await expect(bubble(page)).toContainText('quand tu es prêt')
  await block.getByRole('button', { name: 'C’est parti' }).click()
  await expect(bubble(page)).toHaveCount(0)
  await expect(block.locator('.sprint-word')).toBeVisible()
})

test('écoute dehors : le lien sur l’accueil, puis la visite de la page', async ({ page }) => {
  await only(page, ['ecoute-dehors-lien', 'ecoute-dehors'])
  await page.goto('/')
  await learn(page, 230)
  await expect(bubble(page)).toContainText('Envie d’écouter du vrai portugais', { timeout: 15000 })
  await page.waitForTimeout(3500)
  await page.screenshot({ path: 'test-results/didacticiel-podcasts-lien.png' })
  await bubble(page).getByRole('button', { name: 'Compris !' }).click()
  await page.getByRole('button', { name: 'Écouter des podcasts' }).click()
  await expect(bubble(page)).toContainText('Des podcasts gratuits', { timeout: 10000 })
  await bubble(page).getByRole('button', { name: 'Suivant' }).click()
  await expect(bubble(page)).toContainText('Colle ici la transcription')
  await bubble(page).getByRole('button', { name: 'Suivant' }).click()
  await expect(bubble(page)).toContainText('dès 95 %')
  await page.waitForTimeout(3500)
  await page.screenshot({ path: 'test-results/didacticiel-podcasts.png' })
  await bubble(page).getByRole('button', { name: 'Compris !' }).click()
  await expect(bubble(page)).toHaveCount(0)
})

test('écoute éclair de la leçon : Sardi l’explique (pas dans le jeu chronométré)', async ({ page }) => {
  await only(page, ['volet-eclair'])
  await page.goto('/')
  await learn(page, 5000, 3)
  await page.getByRole('button', { name: /^(Leçon du jour|Encore une leçon)/ }).click()
  const block = page.locator('.session .flash:not(.listen):not(.ear):not(.sprint)')
  // Laisse l'écran suivant s'afficher avant de jouer : le bloc peut arriver juste après une réponse.
  for (let i = 0; i < 300 && !(await block.waitFor({ timeout: 600 }).then(() => true, () => false)); i++) await playStep(page)
  await expect(bubble(page)).toContainText('trouve quand ça se passe', { timeout: 10000 })
  await bubble(page).getByRole('button', { name: 'Compris !' }).click()
  await expect(bubble(page)).toHaveCount(0)
})
