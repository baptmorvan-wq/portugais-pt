import { expect, test, type Page } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    ;(window as unknown as { __FALA_TEST__: boolean }).__FALA_TEST__ = true
  })
})

/** Marque les n premiers mots du catalogue comme appris il y a quelques jours ; ids de stories lues en option. */
async function learnFirst(page: Page, n: number, readAll = false) {
  await page.evaluate(
    async ([n, readAll]) => {
      const [voc, conj, hist] = await Promise.all(['vocabulaire', 'conjugaisons', 'histoires'].map((f) => fetch(`./data/${f}.json`).then((x) => x.json())))
      const items = [...voc.items, ...conj.items].sort((a: { rank: number }, b: { rank: number }) => a.rank - b.rank).slice(0, n as number)
      const day = 86400000
      const t0 = Date.now() - 5 * day
      await new Promise<void>((res, rej) => {
        const r = indexedDB.open('portugais-pt')
        r.onerror = () => rej(r.error)
        r.onsuccess = () => {
          const tx = r.result.transaction(['cards', 'meta'], 'readwrite')
          for (const it of items)
            tx.objectStore('cards').put({
              id: it.id,
              fsrs: { due: new Date(Date.now() + 10 * day), stability: 20, difficulty: 4, elapsed_days: 0, scheduled_days: 15, learning_steps: 0, reps: 4, lapses: 0, state: 2, last_review: new Date(t0) },
              introducedAt: new Date(t0),
              learnedAt: new Date(t0),
              correct: 4,
              wrong: 0,
            })
          if (readAll) for (const s of hist.stories) tx.objectStore('meta').put({ key: 'story:read:' + s.id, value: new Date(t0).toISOString() })
          tx.oncomplete = () => res()
          tx.onerror = () => rej(tx.error)
        }
      })
    },
    [n, readAll] as const,
  )
}

async function fresh(page: Page) {
  await page.goto('/')
  await page.evaluate(() => indexedDB.databases().then((dbs) => Promise.all(dbs.map((d) => indexedDB.deleteDatabase(d.name!)))))
  await page.goto('/')
  await page.getByRole('button', { name: /Leçon du jour/ }).waitFor()
}

const EPISODE = 'Hoje vamos falar sobre a cidade de Lisboa. Eu moro perto do rio e gosto muito de passear ao domingo. Às vezes vou ao mercado comprar fruta fresca e pão. O elétrico passa à frente da minha casa.'

test('écoute dehors : podcasts, part de mots connus d’une transcription, mots à apprendre', async ({ page }) => {
  await fresh(page)
  await learnFirst(page, 230)
  await page.goto('/')
  await page.getByRole('button', { name: 'Écouter des podcasts' }).click()
  await expect(page.getByRole('heading', { name: 'Podcasts en portugais du Portugal' })).toBeVisible()
  await expect(page.locator('.outside-pod')).toHaveCount(8)
  await page.getByLabel('Transcription en portugais').fill(EPISODE)
  await page.getByRole('button', { name: 'Mesurer' }).click()
  const res = page.locator('.outside-res')
  await expect(res).toBeVisible()
  await expect(res.locator('.outside-pct')).toHaveText(/^\d+ %$/)
  const pct = Number((await res.locator('.outside-pct').textContent())!.replace(/\D/g, ''))
  expect(pct).toBeGreaterThan(50)
  expect(pct).toBeLessThan(100)
  await page.locator('#splash').waitFor({ state: 'detached' }).catch(() => undefined)
  await page.screenshot({ path: 'test-results/ecoute-dehors.png', fullPage: true })
  // Des mots du catalogue pas encore appris : on peut les ajouter à la prochaine leçon.
  await expect(res.getByRole('heading', { name: 'Mots de Fala à apprendre' })).toBeVisible()
  await res.getByRole('button', { name: 'Les apprendre' }).click()
  await expect(res).toContainText('ils arrivent dans ta prochaine leçon')
  const n = await page.evaluate(
    () =>
      new Promise<number>((res) => {
        const r = indexedDB.open('portugais-pt')
        r.onsuccess = () => {
          const q = r.result.transaction('cards').objectStore('cards').count()
          q.onsuccess = () => res(q.result)
        }
      }),
  )
  expect(n).toBeGreaterThan(230)
  await page.getByRole('button', { name: 'Retour' }).click()
  await expect(page.getByRole('button', { name: /Leçon du jour/ })).toBeVisible()
})

test('toutes les histoires lues : Sardi en écrit une nouvelle, vérifiée pt-PT', async ({ page }) => {
  const asked: string[] = []
  // 1re proposition brésilienne (refusée), 2e correcte.
  const drafts = [
    { title: 'O ônibus', titleFr: 'Le bus', sentences: [{ pt: 'Você pega o ônibus.', fr: 'Tu prends le bus.' }] },
    {
      title: 'Um dia em casa',
      titleFr: 'Une journée à la maison',
      sentences: [
        { pt: 'Hoje a Inês está em casa.', fr: 'Aujourd’hui Inês est à la maison.' },
        { pt: 'Ela come pão com a mãe.', fr: 'Elle mange du pain avec sa mère.' },
        { pt: 'Depois, o pai chega.', fr: 'Ensuite, le père arrive.' },
        { pt: 'Eles falam muito.', fr: 'Ils parlent beaucoup.' },
        { pt: 'A Inês está muito bem.', fr: 'Inês va très bien.' },
      ],
    },
  ]
  await page.route('https://generativelanguage.googleapis.com/**', async (route) => {
    asked.push(route.request().postData() ?? '')
    const text = JSON.stringify(drafts[Math.min(asked.length - 1, 1)])
    const body = `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] })}\n\n`
    await route.fulfill({ status: 200, headers: { 'content-type': 'text/event-stream', 'access-control-allow-origin': '*' }, body })
  })
  await fresh(page)
  await learnFirst(page, 700, true)
  // Sans clé : pas de bouton.
  await page.goto('/')
  await page.getByRole('button', { name: /Leçon du jour/ }).waitFor()
  await expect(page.locator('.story-card')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Une nouvelle histoire de Sardi' })).toHaveCount(0)
  await page.evaluate(() => localStorage.setItem('fala.geminiKey', 'AIza-test-key-0123456789abcdef'))
  await page.goto('/')
  const btn = page.getByRole('button', { name: 'Une nouvelle histoire de Sardi' })
  await btn.scrollIntoViewIfNeeded()
  await page.locator('#splash').waitFor({ state: 'detached' }).catch(() => undefined)
  await page.screenshot({ path: 'test-results/histoire-sardi-bouton.png' })
  await btn.click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Um dia em casa')
  expect(asked.length).toBe(2)
  await page.getByRole('button', { name: 'Retour' }).first().click()
  const card = page.locator('.story-card')
  await expect(card).toContainText('Um dia em casa')
  await expect(card).toContainText('écrite par Sardi')
  await page.screenshot({ path: 'test-results/histoire-sardi-carte.png' })
})
