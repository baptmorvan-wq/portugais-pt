import { expect, test, type Page } from '@playwright/test'

// Réponse dite au micro : un verbe mal conjugué compte comme une erreur sur ce verbe et ce temps
// (section Verbes) ; une faute d'un autre type ne pénalise pas la forme travaillée.

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as Record<string, unknown>
    w.__FALA_TEST__ = true
    localStorage.setItem('fala.geminiKey', 'cle-de-test')
    class FakeRec {
      lang = ''
      interimResults = false
      maxAlternatives = 1
      continuous = false
      onresult: ((e: unknown) => void) | null = null
      onerror: ((e: unknown) => void) | null = null
      onend: (() => void) | null = null
      constructor() {
        w.__rec = this
      }
      start() {}
      stop() {
        setTimeout(() => this.onend?.(), 50)
      }
      abort() {}
      say(text: string) {
        this.onresult?.({ results: [Object.assign([{ transcript: text }], { isFinal: false })] })
      }
    }
    w.webkitSpeechRecognition = w.SpeechRecognition = FakeRec
    // Pas de vrai micro dans le navigateur de test : la dictée (simulée) écoute seule.
    Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: () => Promise.reject(new Error('pas de micro')) }, configurable: true })
  })
})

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

async function openQuestion(page: Page) {
  await page.goto('/')
  await learn(page, ['v.fazer', 'v.por', 'v.querer', 'v.comer', 'v.estar', 'v.ir', 'v.ter', 'v.ser'])
  // Formes déjà apprises (leçons Verbe) : on ne s'entraîne que sur celles-là (19/12).
  const verbs = ['fazer', 'pôr', 'querer', 'comer', 'estar', 'ir', 'ter', 'ser']
  const cells = [0, 1, 2].flatMap((t) => [0, 1, 2, 3, 4].flatMap((p) => [...verbs.map((v) => `vb:${v}:${t}:${p}`), ...['-ar', '-er', '-ir'].map((g) => `vp:${g}:${t}:${p}`)]))
  await learn(page, cells)
  await page.reload()
  await page.getByRole('button', { name: 'Conjugaison' }).click()
  await page.getByRole('button', { name: /^S’entraîner/ }).click()

  // Avance jusqu'à une question « Réponds ».
  const reveal = page.getByRole('button', { name: 'Voir la réponse' })
  const again = page.getByRole('button', { name: 'Encore' })
  for (let i = 0; i < 40; i++) {
    await expect(page.locator('.vq').or(reveal).or(again)).toBeVisible()
    if (await page.locator('.vq').isVisible()) break
    // Série finie sans question « Réponds » (tirage au hasard) : on en relance une.
    if (await again.isVisible()) {
      await again.click()
      continue
    }
    await reveal.click()
    await page.locator('[data-correct="true"]').first().click()
    await page.waitForTimeout(150)
  }
  await expect(page.locator('.vq')).toBeVisible()

}


function sardiSays(page: Page, verdict: object) {
  return page.route(/generativelanguage\.googleapis\.com/, (route) =>
    route.fulfill({
      status: 200,
      contentType: 'text/event-stream',
      body: `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(verdict) }] } }] })}\n\n`,
    }),
  )
}

async function answer(page: Page, text: string) {
  await page.getByRole('button', { name: 'Répondre au micro' }).click()
  await page.waitForFunction(() => !!(window as unknown as { __rec?: unknown }).__rec)
  await page.evaluate((t) => (window as unknown as { __rec: { say: (t: string) => void } }).__rec.say(t), text)
  await page.getByRole('button', { name: 'Terminé' }).click()
  await page.getByRole('button', { name: 'Envoyer' }).click()
}

type Card = { id: string; correct: number; wrong: number }
function verbCards(page: Page): Promise<Card[]> {
  return page.evaluate(async () => {
    const db: IDBDatabase = await new Promise((res, rej) => {
      const r = indexedDB.open('portugais-pt')
      r.onsuccess = () => res(r.result)
      r.onerror = () => rej(r.error)
    })
    const all: Card[] = await new Promise((res) => {
      const q = db.transaction('cards').objectStore('cards').getAll()
      q.onsuccess = () => res(q.result as Card[])
    })
    db.close()
    return all.filter((c) => /^v[bps]:/.test(c.id)).map(({ id, correct, wrong }) => ({ id, correct, wrong }))
  })
}

test('verbe mal conjugué dans ma phrase : compté sur ce verbe et ce temps, sa conjugaison s’affiche', async ({ page }) => {
  await openQuestion(page)
  // ter au passé, « eu » (tive) : sauf si c'est justement la forme demandée, alors fazer (fiz).
  const model = (await page.locator('.vq').getAttribute('data-model'))!
  const [inf, said, fixed, id] = /\btive\b/i.test(model) ? ['fazer', 'fez', 'fiz', 'vb:fazer:1:0'] : ['ter', 'teve', 'tive', 'vb:ter:1:0']
  await sardiSays(page, {
    ok: false,
    corrige: `Não, ${fixed} trabalho.`,
    remarque: `Au passé, « eu » : ${fixed}.`,
    faute: 'verbe',
    verbes: [{ dit: said, correct: fixed, infinitif: inf, temps: 'Passé (pretérito perfeito)', personne: 'eu' }],
  })
  await answer(page, `não ${said} trabalho`)
  await expect(page.locator('.vq .notice.err')).toBeVisible()
  await expect(page.locator('.vq-slip')).toContainText(`${inf} · passé`)
  await expect(page.locator('.vq-slip .cell.target')).toContainText(fixed)
  await page.getByRole('button', { name: 'Continuer' }).scrollIntoViewIfNeeded()
  await page.screenshot({ path: 'test-results/erreur-verbe.png' })
  await page.getByRole('button', { name: 'Continuer' }).click()
  await expect.poll(async () => (await verbCards(page)).find((c) => c.id === id)?.wrong).toBe(1)
})

test('faute d’article avec la bonne forme : la forme travaillée compte juste', async ({ page }) => {
  await openQuestion(page)
  const model = (await page.locator('.vq').getAttribute('data-model'))!
  await sardiSays(page, { ok: false, corrige: model, remarque: 'Attention à l’article.', faute: 'autre', verbes: [] })
  // La phrase modèle sans « Sim » et avec une fin fautive (article) : le verbe est le bon.
  const mine = model.replace(/^Sim,?\s*/, '').replace(/\s+\S+[.?!]$/, ' os coisas')
  const before = await verbCards(page)
  await answer(page, mine)
  await expect(page.locator('.vq .notice.err')).toBeVisible()
  await page.getByRole('button', { name: 'Continuer' }).click()
  await page.waitForTimeout(300)
  const after = await verbCards(page)
  expect(after.reduce((n, c) => n + c.wrong, 0)).toBe(before.reduce((n, c) => n + c.wrong, 0))
  expect(after.reduce((n, c) => n + c.correct, 0)).toBe(before.reduce((n, c) => n + c.correct, 0) + 1)
})
