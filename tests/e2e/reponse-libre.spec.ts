import { expect, test, type Page } from '@playwright/test'

// « Réponds à voix haute » : une réponse différente du modèle (non au lieu de oui) compte juste
// quand Sardi la juge valable, et le micro ne coupe pas pendant qu'on réfléchit.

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

function isDictationFix(body: string | null) {
  return !!body && body.includes('Tu relis une dictée vocale')
}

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
  const again = page.getByRole('button', { name: 'Encore une', exact: true })
  for (let i = 0; i < 30; i++) {
    await expect(page.locator('.vq').or(reveal).or(again)).toBeVisible()
    if (await page.locator('.vq').isVisible()) break
    // Peu de formes ouvertes au début : l'entraînement peut finir avant une question, on relance.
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

test('réponse libre jugée valable par Sardi, micro sans coupure', async ({ page }) => {
  const asked: string[] = []
  await page.route(/generativelanguage\.googleapis\.com/, async (route) => {
    // Relecture de la dictée (mots attendus) : pas un jugement, la dictée est gardée telle quelle.
    if (isDictationFix(route.request().postData())) return route.fulfill({ status: 200, contentType: 'text/event-stream', body: '' })
    asked.push(route.request().postData() ?? '')
    const verdict = JSON.stringify({ ok: true, corrige: 'Não, estive no trabalho.', remarque: 'Bonne réponse, bien conjuguée.' })
    await route.fulfill({
      status: 200,
      contentType: 'text/event-stream',
      body: `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: verdict }] } }] })}\n\n`,
    })
  })
  await openQuestion(page)
  await page.getByRole('button', { name: 'Répondre au micro' }).click()
  await expect(page.getByRole('button', { name: 'Terminé' })).toBeVisible()
  await page.waitForFunction(() => !!(window as unknown as { __rec?: unknown }).__rec)
  await page.evaluate(() => (window as unknown as { __rec: { say: (t: string) => void } }).__rec.say('não estive'))
  await expect(page.locator('.live-said')).toHaveText('não estive')
  // Pause de réflexion : rien ne se valide tout seul.
  await page.waitForTimeout(4000)
  await expect(page.getByRole('button', { name: 'Terminé' })).toBeVisible()
  await page.evaluate(() => (window as unknown as { __rec: { say: (t: string) => void } }).__rec.say('não estive no trabalho'))
  await page.screenshot({ path: 'test-results/reponse-libre-ecoute.png' })
  await page.getByRole('button', { name: 'Terminé' }).click()
  // La transcription se relit (et se corrige) avant d'être envoyée : rien n'est jugé avant « Envoyer ».
  await expect(page.locator('.vq-draft')).toHaveValue('Não estive no trabalho')
  expect(asked.length).toBe(0)
  await page.getByRole('button', { name: 'Envoyer' }).click()

  await expect(page.getByText('Réponse valable !')).toBeVisible()
  await expect(page.locator('.own-said')).toHaveText('Não estive no trabalho')
  await expect(page.locator('.own-answer')).toContainText('Autre réponse possible')
  expect(asked.length).toBe(1)
  expect(asked[0]).toMatch(/não estive no trabalho/i)
  await page.screenshot({ path: 'test-results/reponse-libre-valable.png' })
  // Rien n'est caché sous Sardi : on descend en bas de page et « Continuer » se touche.
  await page.mouse.wheel(0, 2000)
  await page.waitForTimeout(400)
  await page.getByRole('button', { name: 'Continuer' }).click()
})

test('sans clé Sardi : la réponse différente se juge soi-même', async ({ page }) => {
  await page.addInitScript(() => localStorage.removeItem('fala.geminiKey'))
  await openQuestion(page)
  await page.getByRole('button', { name: 'Répondre au micro' }).click()
  await page.waitForFunction(() => !!(window as unknown as { __rec?: unknown }).__rec)
  await page.evaluate(() => (window as unknown as { __rec: { say: (t: string) => void } }).__rec.say('não fui à praia'))
  await page.getByRole('button', { name: 'Terminé' }).click()
  await page.getByRole('button', { name: 'Envoyer' }).click()
  await expect(page.locator('.own-answer')).toContainText('Não fui à praia')
  await expect(page.locator('.own-answer')).toContainText('compte-la juste')
  await expect(page.getByRole('button', { name: /Je savais/ })).toBeVisible()
})

test('« Não » au lieu de « Sim » avec la bonne forme : c’est MA phrase qui s’affiche et que Sardi juge', async ({ page }) => {
  const asked: string[] = []
  await page.route(/generativelanguage\.googleapis\.com/, async (route) => {
    // Relecture de la dictée (mots attendus) : pas un jugement, la dictée est gardée telle quelle.
    if (isDictationFix(route.request().postData())) return route.fulfill({ status: 200, contentType: 'text/event-stream', body: '' })
    asked.push(route.request().postData() ?? '')
    const verdict = JSON.stringify({ ok: true, corrige: '', remarque: 'Bonne réponse négative.' })
    await route.fulfill({
      status: 200,
      contentType: 'text/event-stream',
      body: `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: verdict }] } }] })}\n\n`,
    })
  })
  await openQuestion(page)
  const model = (await page.locator('.vq').getAttribute('data-model'))!
  const mine = model.replace(/^Sim,?\s*/, 'não ').replace(/[.?!]$/, '')
  await page.getByRole('button', { name: 'Répondre au micro' }).click()
  await page.waitForFunction(() => !!(window as unknown as { __rec?: unknown }).__rec)
  await page.evaluate((t) => (window as unknown as { __rec: { say: (t: string) => void } }).__rec.say(t), mine)
  await page.getByRole('button', { name: 'Terminé' }).click()
  await page.getByRole('button', { name: 'Envoyer' }).click()
  await expect(page.getByText('Réponse valable !')).toBeVisible()
  await expect(page.locator('.own-said')).toHaveText('N' + mine.slice(1))
  await expect(page.locator('.own-answer')).toContainText('Autre réponse possible')
  expect(asked.length).toBe(1)
  await page.screenshot({ path: 'test-results/ma-phrase.png' })
})

test('question posée tout de suite ; « Je ne comprends pas la question » : traduction, Sardi, puis aide', async ({ page }) => {
  await page.route(/generativelanguage\.googleapis\.com/, async (route) => {
    const text = '**Tu es allé à la plage hier ?** On te demande ce que tu as fait hier.'
    await route.fulfill({
      status: 200,
      contentType: 'text/event-stream',
      body: `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] })}\n\n`,
    })
  })
  await openQuestion(page)
  await expect(page.getByRole('button', { name: 'À moi' })).toHaveCount(0)
  await expect(page.locator('.vq-timer')).toBeVisible()
  await page.getByRole('button', { name: 'Je ne comprends pas la question' }).click()
  await expect(page.locator('.vq-help-fr')).toContainText(/\b(tu|vous) .+ \?$/)
  await expect(page.locator('.vq-help-sardi')).toContainText('On te demande')
  // Forme nouvelle : la conjugaison est déjà là, pas d'étapes d'aide.
  if (!(await page.locator('.vq-conj-new').isVisible())) {
    await page.getByRole('button', { name: 'Aide-moi à répondre' }).click()
    await expect(page.locator('.vq-help-gap .gap')).toBeVisible()
    await page.screenshot({ path: 'test-results/je-ne-comprends-pas.png' })
    await page.getByRole('button', { name: 'Voir la conjugaison' }).click()
  }
  await expect(page.locator('.vq-help .mini-row')).toBeVisible()
  // Le micro reste là : on peut toujours répondre.
  await expect(page.getByRole('button', { name: 'Répondre au micro' })).toBeVisible()
})

test('« Je ne sais pas le conjuguer » : la conjugaison et la phrase réponse tout de suite, puis on la dit', async ({ page }) => {
  await openQuestion(page)
  const isNew = await page.locator('.vq-conj-new').isVisible()
  if (isNew) {
    // Forme jamais réussie : conjugaison et réponse montrées d'office, le bouton est inutile.
    await expect(page.getByRole('button', { name: 'Je ne sais pas le conjuguer' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Je ne comprends pas la question' })).toBeVisible()
    await page.screenshot({ path: 'test-results/forme-nouvelle.png' })
  } else await page.getByRole('button', { name: 'Je ne sais pas le conjuguer' }).click()
  // Pas de traduction imposée : on a compris la question, c'est le verbe qui manque.
  await expect(page.locator('.vq-help-fr')).toHaveCount(0)
  await expect(page.locator('.vq-conj .mini-row .cell.target')).toBeVisible()
  await expect(page.locator('.vq-conj-answer')).toContainText(/\S/)
  if (!isNew) await expect(page.getByRole('button', { name: 'Je ne comprends pas la question' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Répondre au micro' })).toBeVisible()
  await page.screenshot({ path: 'test-results/je-ne-sais-pas-conjuguer.png' })
})

test('une minute au plus : la réponse s’affiche, mais jamais pendant qu’on parle', async ({ page }) => {
  await page.clock.install()
  await openQuestion(page)
  // En train de parler : la minute passe, le micro ne coupe pas.
  await page.getByRole('button', { name: 'Répondre au micro' }).click()
  await expect(page.getByRole('button', { name: 'Terminé' })).toBeVisible()
  await page.clock.fastForward(65000)
  await expect(page.getByRole('button', { name: 'Terminé' })).toBeVisible()
  await page.getByRole('button', { name: 'Recommencer' }).click()
  await page.clock.fastForward(2000)
  await expect(page.getByText('Une minute est passée')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Continuer' })).toBeVisible()
})

test('la transcription se corrige au clavier avant « Envoyer », puis juste ou faux tout de suite', async ({ page }) => {
  const asked: string[] = []
  await page.route(/generativelanguage\.googleapis\.com/, async (route) => {
    // Relecture de la dictée (mots attendus) : pas un jugement, la dictée est gardée telle quelle.
    if (isDictationFix(route.request().postData())) return route.fulfill({ status: 200, contentType: 'text/event-stream', body: '' })
    asked.push(route.request().postData() ?? '')
    const verdict = JSON.stringify({ ok: false, corrige: '', remarque: 'Ce n’est pas le bon temps.' })
    await route.fulfill({
      status: 200,
      contentType: 'text/event-stream',
      body: `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: verdict }] } }] })}\n\n`,
    })
  })
  await openQuestion(page)
  await page.getByRole('button', { name: 'Répondre au micro' }).click()
  await page.waitForFunction(() => !!(window as unknown as { __rec?: unknown }).__rec)
  await page.evaluate(() => (window as unknown as { __rec: { say: (t: string) => void } }).__rec.say('não est ive'))
  await page.getByRole('button', { name: 'Terminé' }).click()
  const box = page.locator('.vq-draft')
  await expect(box).toHaveValue('Não est ive')
  await box.fill('Não vou estar')
  await page.screenshot({ path: 'test-results/reponse-corrigee.png' })
  await page.getByRole('button', { name: 'Envoyer' }).click()
  // Faux tout de suite : pas de « Réessaie », la correction et « Continuer ».
  await expect(page.locator('.notice.err')).toBeVisible()
  await expect(page.locator('.own-said')).toHaveText('Não vou estar')
  expect(asked[0]).toContain('Não vou estar')
  await expect(page.getByRole('button', { name: 'Continuer' })).toBeVisible()
  await expect(page.getByText(/Réessaie/)).toHaveCount(0)
})

test('« FR » à garder appuyé : la même phrase en français, mêmes couleurs ; on relâche, retour au portugais', async ({ page }) => {
  await openQuestion(page)
  const see = page.getByRole('button', { name: 'Voir la question' })
  if (await see.isVisible()) await see.click()
  const pt = page.locator('.vq-text[lang="pt-PT"]')
  await expect(pt.locator('.qa-when')).toBeVisible()
  await expect(pt.locator('.qa-verb')).toBeVisible()
  const ptText = (await pt.locator('> span').textContent())!
  expect(ptText).toMatch(/\?$/)

  const fr = page.getByRole('button', { name: 'Garder appuyé pour voir en français' })
  const box = (await fr.boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  const frLine = page.locator('.vq-fr')
  await expect(frLine).toBeVisible()
  await expect(frLine).toContainText(/ \?$/)
  await expect(frLine.locator('.qa-when')).toBeVisible()
  await expect(frLine.locator('.qa-verb')).toHaveText(/^(tu|vous) /)
  await expect(pt).toHaveCount(0)
  await page.screenshot({ path: 'test-results/fr-question.png' })
  await page.mouse.up()
  await expect(frLine).toHaveCount(0)
  await expect(pt.locator('> span')).toHaveText(ptText)

  // Réponse affichée : le même bouton la met aussi en français.
  await page.locator('[data-correct="true"]').first().click()
  const answer = page.locator('.drill-answer')
  await expect(answer.locator('.qa-verb')).toBeVisible()
  const box2 = (await fr.boundingBox())!
  await page.mouse.move(box2.x + box2.width / 2, box2.y + box2.height / 2)
  await page.mouse.down()
  await expect(answer).toContainText(/^Oui, /)
  await expect(page.locator('.vq-fr')).toBeVisible()
  await page.screenshot({ path: 'test-results/fr-reponse.png' })
  await page.mouse.up()
  await expect(answer).toContainText(/^Sim, /)
})

test('dictée qui connaît la réponse attendue : Sardi remet le mot qui sonne pareil, la case se met à jour', async ({ page }) => {
  const judged: string[] = []
  let model = ''
  await page.route(/generativelanguage\.googleapis\.com/, async (route) => {
    const body = route.request().postData() ?? ''
    if (!isDictationFix(body)) judged.push(body)
    const text = isDictationFix(body) ? model : JSON.stringify({ ok: true, corrige: '', remarque: 'Bien.' })
    await route.fulfill({
      status: 200,
      contentType: 'text/event-stream',
      body: `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] })}\n\n`,
    })
  })
  await openQuestion(page)
  model = (await page.locator('.vq').getAttribute('data-model'))!.replace(/[.?!]$/, '')
  // La dictée a mal compris le dernier mot (comme « semana » pour « sábado »).
  const words = model.split(' ')
  const misheard = [...words.slice(0, -1), 'semana'].join(' ')
  await page.getByRole('button', { name: 'Répondre au micro' }).click()
  await page.waitForFunction(() => !!(window as unknown as { __rec?: unknown }).__rec)
  await page.evaluate((t) => (window as unknown as { __rec: { say: (t: string) => void } }).__rec.say(t), misheard.toLowerCase())
  await page.getByRole('button', { name: 'Terminé' }).click()
  const box = page.locator('.vq-draft')
  await expect(box).toHaveValue(model[0].toUpperCase() + model.slice(1))
  await page.screenshot({ path: 'test-results/dictee-attendue.png' })
  await page.getByRole('button', { name: 'Envoyer' }).click()
  await expect(page.getByRole('button', { name: 'Continuer' })).toBeVisible()
  await expect(page.locator('.notice.err')).toHaveCount(0)
  expect(judged.length).toBe(0)
})
