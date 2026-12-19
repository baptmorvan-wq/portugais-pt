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
  await page.getByRole('button', { name: 'Conjugaison' }).waitFor()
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

/** Répond juste à l'écrit jusqu'à la fin de l'entraînement ; renvoie les réponses. */
async function answerAll(page: Page): Promise<string[]> {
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
  return answers
}

test('branche Conjugaison : carte, entraînement en phrases, découverte d’une unité', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Conjugaison' }).click()
  await expect(page.getByText('Apprends d’abord quelques verbes')).toBeVisible()

  await learn(page, ['v.fazer', 'v.por', 'v.querer', 'v.comer'])
  await page.reload()
  await page.getByRole('button', { name: 'Conjugaison' }).click()
  // Prochaine unité et carte verbes × temps rangée par familles.
  await expect(page.locator('.unit-next')).toContainText('Les 4 piliers')
  await expect(page.locator('.cg-fam', { hasText: 'Fiz, disse, quis' })).toBeVisible()
  await expect(page.locator('.cg-row', { hasText: 'fazer' }).locator('.cg-cell.s-vide')).toHaveCount(3)

  // Fiche d'un verbe : formes clés, règles de ses familles, tables avec subjonctifs repliés.
  await page.locator('.cg-row', { hasText: 'fazer' }).click()
  await expect(page.locator('.unit-rule', { hasText: 'Fiz, disse, quis' })).toBeVisible()
  await expect(page.locator('.unit-rule', { hasText: 'Seul « eu » change' })).toBeVisible()
  await expect(page.locator('.conj-row.irr', { hasText: 'fiz' }).first()).toBeVisible()
  await page.getByText('Subjonctifs et impératif').click()
  await expect(page.getByText('faça', { exact: true }).first()).toBeVisible()
  await page.getByRole('button', { name: '← Verbes' }).click()

  // Rien d'appris : pas d'entraînement sur des formes jamais vues (19/12).
  await expect(page.getByText('Tes verbes s’apprennent dans les leçons Verbe')).toBeVisible()
  // Le présent régulier en -er appris (comme après une leçon Verbe).
  await learn(page, [0, 1, 2, 3, 4].map((p) => `vp:-er:0:${p}`))
  await page.reload()
  await page.getByRole('button', { name: 'Conjugaison' }).click()

  // Oral : un repère de temps, dire, révéler, s'auto-noter.
  await page.getByRole('button', { name: /^S’entraîner/ }).click()
  const doneText = page.getByText('phrases réussies')
  let n = 0
  while (!(await doneText.isVisible().catch(() => false))) {
    await expect(page.locator('.drill-prompt.phrase .who').or(page.locator('.vq'))).toBeVisible()
    const counter = page.getByText(/^\d+ \/ \d+$/)
    const at = await counter.textContent()
    if (await page.locator('.vq').isVisible()) {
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
  // Seule l'unité ouverte (réguliers du présent) : faço, faz attendent leur famille.
  expect(n).toBeGreaterThanOrEqual(5)
  await expect(page.getByText(`${n} / ${n}`)).toBeVisible()
  await page.getByRole('button', { name: 'Retour aux verbes' }).click()
  await expect(page.locator('.cg-row', { hasText: '-er' }).locator('.cg-cell').first()).toHaveClass(/s-ouvert/)

  // Écrit : une erreur donne un indice sans la réponse, puis on corrige.
  await page.getByRole('button', { name: 'Répondre en écrivant' }).click()
  await page.getByRole('button', { name: /^S’entraîner/ }).click()
  const input = page.locator('input[data-answer]')
  const answer = (await input.getAttribute('data-answer'))!
  const wasSeen = (await input.getAttribute('data-seen')) === 'true'
  await input.fill('zzz')
  await page.getByRole('button', { name: 'Vérifier' }).click()
  if (wasSeen) {
    await expect(page.locator('.drill-hint')).toContainText('Réessaie')
    await input.fill(answer)
    await page.getByRole('button', { name: 'Vérifier' }).click()
    await expect(page.getByText('Corrigé tout seul : bravo.')).toBeVisible()
  } else {
    // Forme jamais réussie : le modèle tout de suite, pas d'indice.
    await expect(page.getByText('Voici la forme.', { exact: true })).toBeVisible()
  }
  await page.getByRole('button', { name: 'Continuer' }).click()
  await page.getByRole('button', { name: 'Arrêter' }).click()

  // Découverte des 4 piliers (pas de question) : écouter, la règle, construire soi-même.
  await page.getByRole('button', { name: 'Découvrir', exact: true }).click()
  await expect(page.locator('.unit-pair')).toHaveCount(2)
  await page.getByRole('button', { name: 'Continuer' }).click()
  await expect(page.locator('.unit-rule-text')).toContainText('à retenir tels quels')
  await page.getByRole('button', { name: 'À toi de construire' }).click()
  const built = await answerAll(page)
  expect(built).toContain('é')
  await page.getByRole('button', { name: 'Retour aux verbes' }).click()
  await expect(page.locator('.cg-row', { hasText: 'ser' }).first().locator('.cg-cell').first()).toHaveClass(/s-ouvert/)

  // Unité suivante : « Seul eu change », avec la question « qu'est-ce qui change ? ».
  await expect(page.locator('.unit-next')).toContainText('Seul « eu » change')
  await page.getByRole('button', { name: 'Découvrir', exact: true }).click()
  await page.getByRole('button', { name: 'Continuer' }).click()
  await page.locator('[data-correct="true"]').click()
  await expect(page.locator('.choice.right')).toHaveText('Seule la forme « eu » est spéciale')
  await page.getByRole('button', { name: 'Continuer' }).click()
  await expect(page.locator('.unit-rule-text')).toContainText('faço')
  await page.getByRole('button', { name: 'À toi de construire' }).click()
  const eu = await answerAll(page)
  expect(eu).toContain('faço')
  await page.getByRole('button', { name: 'Retour aux verbes' }).click()
  await expect(page.locator('.unit-next')).toContainText('Comme tenho')
})

test('leçon Verbe : Sardi annonce l’objectif, le verbe est appris avant toute question', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('fala.goals.test', '1'))
  await page.goto('/')
  await learn(page, ['v.fazer', 'v.ir', 'v.comer'])
  await page.reload()
  // L'objectif de la prochaine leçon est annoncé sur l'accueil.
  await expect(page.locator('.lesson-goal')).toContainText(/Objectif : \S+ au présent/)
  await page.getByRole('button', { name: /^(Leçon du jour|Encore une leçon)/ }).click()
  await expect(page.locator('.goal-intro')).toContainText('Dans cette leçon, on apprend')
  await page.waitForTimeout(900)
  await page.screenshot({ path: 'test-results/objectif-lecon.png' })
  await page.locator('.goal-go').click()
  await expect(page.locator('.goal-chip')).toContainText('au présent')
  const saw = new Set<string>()
  let sawVerb = false
  for (let i = 0; i < 400; i++) {
    if (await page.getByRole('heading', { name: /terminée/ }).isVisible().catch(() => false)) break
    // Jamais de forme découverte en plein exercice.
    expect(await page.getByText(/Forme nouvelle|Nouvelle forme/).count()).toBe(0)
    // Sans voix dans le navigateur de test, « qui parle ? » montre la forme écrite.
    for (const [k, h] of [['tableau', 'Lis et écoute'], ['oreille', /qui parle \?/i], ['reconstruire', 'Choisis la bonne forme'], ['réciter', 'De mémoire']] as const)
      if (await page.getByRole('heading', { name: h }).isVisible().catch(() => false)) saw.add(k)
    if (await page.locator('.vq').isVisible().catch(() => false)) {
      sawVerb = true
      // La question peut disparaître juste à ce moment (fin de leçon) : on ne bloque pas dessus.
      if (await page.getByRole('button', { name: '(test) juste' }).click({ timeout: 3000 }).then(() => true, () => false))
        await page.getByRole('button', { name: 'Continuer' }).click({ timeout: 3000 }).catch(() => undefined)
      continue
    }
    await playStep(page)
  }
  expect([...saw]).toEqual(['tableau', 'oreille', 'reconstruire', 'réciter'])
  // Puis des questions « Réponds » sur ce verbe, juste appris.
  expect(sawVerb).toBe(true)
  await expect(page.getByRole('heading', { name: /terminée/ })).toBeVisible()
  // Les 5 formes sont enregistrées dans les cartes de verbes.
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
  expect(n).toBeGreaterThanOrEqual(5)
})

test('« Changer d’objectif » : on choisit une leçon Révision à la place du verbe', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('fala.goals.test', '1'))
  await page.goto('/')
  await learn(page, ['v.fazer', 'v.ir', 'v.comer'])
  await page.reload()
  await expect(page.locator('.lesson-goal')).toContainText(/Objectif : \S+ au présent/)
  await page.getByRole('button', { name: 'Changer d’objectif' }).click()
  const sheet = page.getByRole('dialog', { name: 'Objectif de la leçon' })
  await expect(sheet.locator('.goal-option-k')).toContainText(['Verbe', 'Mots', 'Révision'])
  await expect(sheet.locator('.goal-option.on')).toContainText('Verbe')
  await page.screenshot({ path: 'test-results/objectif-changer.png' })
  await sheet.getByRole('button', { name: /Révision/ }).click()
  await expect(sheet).toHaveCount(0)
  await expect(page.locator('.lesson-goal')).toContainText(/Objectif : (révisions|entraînement)/)
  await page.getByRole('button', { name: /^(Leçon du jour|Encore une leçon)/ }).click()
  await expect(page.locator('.goal-intro .goal-title')).toHaveText('Révisions')
  await page.locator('.goal-go').click()
  await expect(page.locator('.goal-chip')).toContainText('Révisions')
  await expect(page.getByRole('heading', { name: 'Lis et écoute' })).toHaveCount(0)
  // Le choix ne vaut que pour cette leçon.
  expect(await page.evaluate(() => localStorage.getItem('fala.goalPick'))).toBeNull()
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
  await page.getByRole('button', { name: 'Conjugaison' }).click()
  await page.getByRole('button', { name: /Écoute éclair/ }).click()
  await expect(page.locator('.flash-timer')).toBeVisible()
  // Avec du son, la phrase n'est pas écrite avant la réponse : on l'écoute.
  await expect(page.locator('.flash .vq-text')).toHaveCount(0)
  // Voix lente à côté, et « Afficher la phrase » si c'est trop dur à l'oreille (moitié des points).
  await expect(page.locator('.flash').getByRole('button', { name: /^Écouter lentement : / })).toBeVisible()
  await page.getByRole('button', { name: /Afficher la phrase/ }).click()
  await expect(page.locator('.flash .vq-text')).toHaveText(/^(Eu|Ele|Nós) .+\.$/)
  // Avant de répondre, un mot inconnu se touche : son sens, jamais le temps (« fez » → fazer, faire).
  await expect(page.locator('.flash-tap')).toBeVisible()
  const before = page.locator('.flash .vq-text .gw')
  for (let i = 0; i < (await before.count()); i++) {
    await before.nth(i).click()
    const pop = page.locator('.flash .gloss-pop')
    await expect(pop).toBeVisible()
    await expect(pop).not.toContainText(' : —')
    await expect(pop).not.toContainText(/présent|passé|imparfait|en cours|futur|quand je/i)
    await expect(pop.getByRole('button', { name: /Toute la conjugaison/ })).toHaveCount(0)
    if (i === 1) await page.screenshot({ path: 'test-results/eclair-avant-reponse.png' })
    await before.nth(i).click()
  }
  await expect(page.locator('.flash-tap')).toHaveCount(0)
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

test('entraînement : forme ratée reprise plus loin, 2e essai si déjà sue, « Je l’ai bien dit »', async ({ page }) => {
  await page.goto('/')
  // fazer appris ; son passé déjà réussi une fois (cartes existantes), le présent régulier jamais vu.
  await learn(page, ['v.fazer', ...[0, 1, 2, 3, 4].map((p) => `vb:fazer:1:${p}`)])
  await page.reload()
  await page.getByRole('button', { name: 'Conjugaison' }).click()
  await page.getByRole('button', { name: 'Répondre en écrivant' }).click()
  await page.getByRole('button', { name: /^S’entraîner/ }).click()

  const counter = page.getByText(/^\d+ \/ \d+$/)
  const total = async () => Number((await counter.textContent())!.split('/')[1])
  const before = await total()
  const input = page.locator('input[data-answer]')
  const first = (await input.getAttribute('data-answer'))!
  const seen = (await input.getAttribute('data-seen')) === 'true'
  await input.fill('zzz')
  await page.getByRole('button', { name: 'Vérifier' }).click()
  if (seen) {
    // Déjà sue : un indice, on réessaie.
    await expect(page.locator('.drill-hint')).toContainText('Réessaie')
    await input.fill('zzz')
    await page.getByRole('button', { name: 'Vérifier' }).click()
  } else {
    // Jamais sue : le modèle tout de suite.
    await expect(page.getByText('Voici la forme.', { exact: true })).toBeVisible()
  }
  await page.getByRole('button', { name: 'Continuer' }).click()
  // La forme ratée revient plus loin dans la manche.
  await expect.poll(total).toBe(before + 1)
  const later: string[] = []
  const back = page.getByRole('button', { name: 'Retour aux verbes' })
  while (!(await back.isVisible().catch(() => false))) {
    const ans = (await input.getAttribute('data-answer'))!
    later.push(ans)
    await input.fill(ans)
    await page.getByRole('button', { name: 'Vérifier' }).click()
    await page.getByRole('button', { name: 'Continuer' }).click()
    await expect(input.or(back)).toBeVisible()
  }
  expect(later.some((a) => a.split(' ').some((w) => first.split(' ').includes(w) && w !== 'eu'))).toBe(true)
  await expect(page.getByRole('heading', { name: 'Manche finie' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Encore une' })).toBeVisible()
  await back.click()

  // Oral : une question « Réponds » ratée ; « Je l'ai bien dit » la compte juste.
  await page.getByRole('button', { name: 'Répondre à voix haute' }).click()
  await page.getByRole('button', { name: /^S’entraîner/ }).click()
  const again = page.getByRole('button', { name: 'Encore une', exact: true })
  for (let k = 0; k < 40 && !(await page.locator('.vq').isVisible().catch(() => false)); k++) {
    await expect(page.locator('.vq').or(page.getByRole('button', { name: 'Voir la réponse' })).or(again)).toBeVisible()
    if (await page.locator('.vq').isVisible()) break
    if (await again.isVisible()) {
      await again.click()
      continue
    }
    await page.getByRole('button', { name: 'Voir la réponse' }).click()
    await page.locator('[data-correct="true"]').first().click()
  }
  await page.getByRole('button', { name: '(test) verbe faux' }).click()
  const retry = page.locator('.vq-retry')
  if (await retry.isVisible()) {
    await expect(retry.locator('mark.vq-wrong')).toHaveText(/^(fazer|dizer|querer)$/)
    await expect(retry).toContainText('Réessaie')
  } else {
    await expect(page.locator('.vq .notice.err')).toBeVisible()
  }
  await page.getByRole('button', { name: 'Je l’ai bien dit' }).click()
  await expect(page.locator('.vq-retry')).toHaveCount(0)
  expect(await page.evaluate(() => localStorage.getItem('fala.bienDit'))).toBe('1')
})

test('paires pièges : pus / pude, choisir la forme qui va avec le sens', async ({ page }) => {
  await page.goto('/')
  await learn(page, ['v.fazer', 'vb:pôr:1:0', 'vb:poder:1:0'])
  await page.reload()
  await page.getByRole('button', { name: 'Conjugaison' }).click()
  await page.getByRole('button', { name: /^Paires pièges/ }).click()
  await expect(page.locator('.trap-choices .choice')).toHaveCount(2)
  await expect(page.locator('.trap-choices')).toContainText('pus')
  await expect(page.locator('.trap-choices')).toContainText('pude')
  // Une erreur : la bonne forme s'affiche, et la forme compte comme ratée.
  await page.locator('.trap-choices .choice:not([data-correct])').click()
  await expect(page.locator('.trap-choices .choice.right')).toBeVisible()
  await page.getByRole('button', { name: 'Continuer' }).click()
  for (let k = 0; k < 7; k++) {
    await page.locator('[data-correct="true"]').click()
    await page.getByRole('button', { name: 'Continuer' }).click()
  }
  await expect(page.getByText('bien distinguées')).toBeVisible()
  await expect(page.getByText('7 / 8')).toBeVisible()
})
