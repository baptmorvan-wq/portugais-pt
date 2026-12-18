import { expect, test, type Page } from '@playwright/test'
import { playStep } from './helpers'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    ;(window as unknown as { __FALA_TEST__: boolean }).__FALA_TEST__ = true
    // Une voix pt-PT factice : sans elle, le navigateur de test n'a aucun son.
    const voice = {
      lang: 'pt-PT',
      name: 'Joana',
      voiceURI: 'joana',
      default: true,
      localService: true,
    }
    speechSynthesis.getVoices = () => [voice as unknown as SpeechSynthesisVoice]
    speechSynthesis.speak = (u: SpeechSynthesisUtterance) => void setTimeout(() => u.onend?.(new Event('end') as SpeechSynthesisEvent), 20)
  })
})

/** 40 mots appris (pas de verbe : pas d'écoute éclair, la leçon a donc son oreille portugaise). */
async function learnWords(page: Page) {
  await page.getByRole('button', { name: 'Conjugaison' }).waitFor()
  await page.evaluate(async () => {
    const vocab: { items: { id: string; kind: string; rank: number }[] } = await (await fetch('data/vocabulaire.json')).json()
    const ids = vocab.items
      .filter((i) => i.kind !== 'verbe')
      .sort((a, b) => a.rank - b.rank)
      .slice(0, 40)
      .map((i) => i.id)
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
        fsrs: {
          due,
          stability: 5,
          difficulty: 5,
          elapsed_days: 0,
          scheduled_days: 5,
          learning_steps: 0,
          reps: 1,
          lapses: 0,
          state: 2,
          last_review: now,
        },
        introducedAt: now,
        learnedAt: now,
        correct: 1,
        wrong: 0,
      })
    await new Promise((res) => (tx.oncomplete = res))
    db.close()
  })
}

for (const theme of ['light', 'dark'] as const)
  test(`oreille portugaise dans la leçon (${theme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme })
    await page.goto('/')
    await learnWords(page)
    await page.reload()
    await page.getByRole('button', { name: /^(Leçon du jour|Encore une leçon)/ }).click()
    const ear = page.locator('.ear')
    for (let i = 0; i < 200 && !(await ear.waitFor({ timeout: 600 }).then(() => true, () => false)); i++) await playStep(page)
    await expect(ear).toBeVisible()
    await expect(ear.getByText('Quel mot entends-tu ?')).toBeVisible()
    // Phrase entendue, pas écrite ; voix normale et lente ; trois mots écrits.
    await expect(ear.getByRole('button', { name: /^Écouter lentement : / })).toBeVisible()
    await expect(ear.locator('.ear-choices .choice')).toHaveCount(3)
    await expect(ear.locator('.ear-reveal')).toHaveCount(0)
    await page.screenshot({
      path: `test-results/oreille-question-${theme}.png`,
    })
    // Mauvaise réponse : la phrase apparaît, le mot surligné, ce qu'on entend et la règle.
    await ear.locator('.ear-choices .choice:not([data-correct])').first().click()
    await expect(ear.locator('.ear-reveal .ear-mark')).toBeVisible()
    await expect(ear.locator('.ear-reveal .ear-heard')).toHaveText(/^« .+ »$/)
    await expect(ear.locator('.ear-reveal .ear-fr')).not.toBeEmpty()
    await expect(ear.locator('.ear-rule')).not.toBeEmpty()
    await page.waitForTimeout(400)
    await page.screenshot({
      path: `test-results/oreille-reponse-${theme}.png`,
    })
    await ear.getByRole('button', { name: 'Continuer' }).click()
    await expect(ear.getByText('2 / 4')).toBeVisible()
    // Sans son : on lit ce qu'on entend et on retrouve le mot.
    await ear.getByRole('button', { name: 'Je ne peux pas écouter' }).click()
    await expect(ear.getByText('Quel mot se dit comme ça ?')).toBeVisible()
    await expect(ear.locator('.ear-heard.big')).toHaveText(/^« .+ »$/)
    await page.screenshot({
      path: `test-results/oreille-sans-son-${theme}.png`,
    })
    for (let k = 0; k < 3; k++) {
      if (k === 2) {
        // Dernière question : une paire d'accent (deux mots écrits, la syllabe forte à trouver).
        await expect(ear.locator('.ear-choices .choice')).toHaveCount(2)
        await page.screenshot({ path: `test-results/oreille-paire-${theme}.png` })
      }
      await ear.locator('[data-correct="true"]').click()
      if (k === 2) await page.screenshot({ path: `test-results/oreille-paire-reponse-${theme}.png` })
      await ear.getByRole('button', { name: 'Continuer' }).click()
    }
    // Fini : la leçon reprend.
    await expect(ear).toHaveCount(0)
  })
