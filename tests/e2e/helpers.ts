import { expect, type Page } from '@playwright/test'

/** Répond correctement à l'étape affichée. Renvoie le type d'étape. */
export async function playStep(page: Page, opts: { wrong?: boolean } = {}): Promise<string> {
  const done = page.getByRole('heading', { name: /terminées|terminée/ })
  if (await done.isVisible().catch(() => false)) return 'done'

  // Manche de conjugaison de fin de leçon (première leçon du jour) : on répond juste.
  // Tout est cherché dans la manche elle-même : l'écran de fin peut la remplacer à tout moment.
  const round = page.locator('.page', { has: page.locator('.ex-label', { hasText: 'Manche de conjugaison' }) })
  if (await round.isVisible().catch(() => false)) {
    const cont = round.getByRole('button', { name: 'Continuer', exact: true })
    if (await cont.isVisible().catch(() => false)) {
      await cont.click({ timeout: 2000 }).catch(() => undefined)
      return 'conj'
    }
    const typed = round.locator('input[aria-label="Le verbe conjugué"][data-answer]')
    if (await typed.isVisible().catch(() => false)) {
      await typed.fill((await typed.getAttribute('data-answer'))!, { timeout: 2000 }).catch(() => undefined)
      await round.getByRole('button', { name: 'Vérifier' }).click({ timeout: 2000 }).catch(() => undefined)
      return 'conj'
    }
    const reveal = round.getByRole('button', { name: 'Voir la réponse' })
    if (await reveal.isVisible().catch(() => false)) await reveal.click({ timeout: 2000 }).catch(() => undefined)
    await round.locator('[data-correct="true"]').first().click({ timeout: 2000 }).catch(() => undefined)
    await page.waitForTimeout(100)
    return 'conj'
  }

  // Leçon à objectif (19/12) : Sardi annonce l'objectif, on commence.
  const goalGo = page.locator('.goal-intro .goal-go')
  if (await goalGo.isVisible().catch(() => false)) {
    await goalGo.click({ timeout: 2000 }).catch(() => undefined)
    return 'goal'
  }
  // Leçon Verbe : la règle, le tableau (Continuer), puis des choix et la récitation (gérés plus bas).
  const learn = page.locator('.verb-learn')
  if (await learn.isVisible().catch(() => false)) {
    const cont = learn.getByRole('button', { name: 'Continuer', exact: true })
    if (await cont.isVisible().catch(() => false)) {
      await cont.click({ timeout: 2000 }).catch(() => undefined)
      return 'learn'
    }
  }

  // Règle à découvrir en fin de leçon (18/12) : écouter, trouver ce qui change, lire la règle, construire.
  const unitIntro = page.locator('.page.unit-intro')
  if (await unitIntro.isVisible().catch(() => false)) {
    for (const name of ['Continuer', 'À toi de construire']) {
      const b = unitIntro.getByRole('button', { name, exact: true })
      if (await b.isVisible().catch(() => false)) {
        await b.click({ timeout: 2000 }).catch(() => undefined)
        return 'conj'
      }
    }
    await unitIntro.locator('[data-correct="true"]').first().click({ timeout: 2000 }).catch(() => undefined)
    return 'conj'
  }

  // Tri « Je connais déjà » : par défaut, on ne connaît aucun des prochains mots.
  const triage = page.getByRole('button', { name: 'Je ne les connais pas, on continue' })
  if (await triage.isVisible().catch(() => false)) {
    await triage.click({ timeout: 2000 }).catch(() => undefined)
    return 'triage'
  }
  const intro = page.getByRole('button', { name: /Je l’ai dit|C’est noté/ })
  if (await intro.isVisible().catch(() => false)) {
    await intro.click({ timeout: 2000 }).catch(() => undefined)
    return 'intro'
  }
  // Sprint des mots (volet du jour) : on lance le chrono.
  const go = page.getByRole('button', { name: 'C’est parti' })
  if (await go.isVisible().catch(() => false)) {
    await go.click({ timeout: 2000 }).catch(() => undefined)
    return 'sprint'
  }
  // Écoute éclair : on reste sur la phrase après la réponse, « Continuer » passe à la suivante.
  const flashCont = page.locator('.flash').getByRole('button', { name: 'Continuer' })
  if (await flashCont.isVisible().catch(() => false)) {
    await flashCont.click({ timeout: 2000 }).catch(() => undefined)
    return 'continue'
  }
  const cont = page.locator('.sheet').getByRole('button', { name: 'Continuer' })
  if (await cont.isVisible().catch(() => false)) {
    await cont.click({ timeout: 2000 }).catch(() => undefined)
    return 'continue'
  }
  const reveal = page.getByRole('button', { name: 'Voir la réponse' })
  if (await reveal.isVisible().catch(() => false)) {
    await reveal.click({ timeout: 2000 }).catch(() => undefined)
    return 'reveal'
  }
  const skipSpeak = page.getByRole('button', { name: 'Je ne peux pas parler maintenant' })
  if (await skipSpeak.isVisible().catch(() => false)) {
    await skipSpeak.click()
    return 'skip-speak'
  }
  const correct = page.locator('[data-correct="true"]')
  if (await correct.count()) {
    const target = opts.wrong ? page.locator('.choices .choice:not([data-correct])').first() : correct.first()
    await target.click({ timeout: 2000 }).catch(() => undefined)
    return 'choice'
  }
  const line = page.locator('.answer-line[data-answer]')
  if (await line.count()) {
    const words = (await line.getAttribute('data-answer'))!.split(' ')
    for (const w of words) await page.locator('.tiles .tile:not(.used)', { hasText: new RegExp(`^${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`) }).first().click()
    await page.getByRole('button', { name: 'Vérifier' }).click()
    return 'order'
  }
  // Phrase à traduire : on recopie la traduction de référence (sans Sardi, elle compte juste).
  const phrase = page.locator('.phrase-ex[data-ref]')
  if (await phrase.isVisible().catch(() => false)) {
    const self = phrase.getByRole('button', { name: 'J’avais juste' })
    if (await self.isVisible().catch(() => false)) {
      await self.click({ timeout: 2000 }).catch(() => undefined)
      return 'phrase'
    }
    const box = phrase.getByRole('textbox', { name: 'Ta traduction en portugais' })
    if (await box.isEnabled().catch(() => false)) {
      await box.fill((await phrase.getAttribute('data-ref'))!)
      await phrase.getByRole('button', { name: 'Vérifier' }).click({ timeout: 2000 }).catch(() => undefined)
      return 'phrase'
    }
  }
  const input = page.locator('input[data-answer]')
  if (await input.count()) {
    await input.fill((await input.getAttribute('data-answer'))!)
    await page.getByRole('button', { name: 'Vérifier' }).click()
    return 'type'
  }
  const match = page.getByText('Relie chaque mot à sa traduction')
  if (await match.isVisible().catch(() => false)) {
    // Associe chaque mot portugais à sa traduction grâce au catalogue chargé dans la page.
    const pairs = await page.evaluate(async () => {
      const r = await fetch('./data/vocabulaire.json').then((x) => x.json())
      const c = await fetch('./data/conjugaisons.json').then((x) => x.json())
      return [...r.items, ...c.items].map((i: { pt: string; fr: string }) => [i.pt, i.fr])
    })
    const map = new Map(pairs as [string, string][])
    const left = page.locator('.match-grid > div:first-child .choice:not(.gone)')
    while ((await left.count()) > 0) {
      const pt = (await left.first().textContent())!.trim()
      await left.first().click()
      await page.locator('.match-grid > div:last-child .choice:not(.gone)', { hasText: map.get(pt)! }).first().click()
      await page.waitForTimeout(80)
    }
    return 'match'
  }
  await page.waitForTimeout(150)
  return 'wait'
}

export async function playUntilDone(page: Page, max = 400, wrongOnce = 0) {
  const kinds: string[] = []
  let wrongLeft = wrongOnce
  for (let i = 0; i < max; i++) {
    const k = await playStep(page, { wrong: wrongLeft > 0 && i > 1 })
    if (k === 'choice' && wrongLeft > 0 && i > 1) wrongLeft--
    kinds.push(k)
    if (k === 'done') return kinds
  }
  throw new Error('Session non terminée : ' + kinds.slice(-20).join(','))
}

export async function bigNumber(page: Page) {
  await expect(page.locator('.big-number')).toBeVisible()
  // Valeur finale (le nombre affiché défile pendant une seconde).
  return Number(await page.locator('.big-number').getAttribute('data-value'))
}

/** Écran « Tes prochains mots » au début d'une leçon : on ne coche rien. */
export async function skipTriage(page: Page) {
  await page.getByRole('button', { name: 'Je ne les connais pas, on continue' }).click()
}

/**
 * Fin de leçon → accueil. Après la première leçon du jour, l'écran « Série prolongée »
 * passe d'abord (bouton « Continuer »), son « Retour à l'accueil » ramène à l'accueil.
 */
export async function backHome(page: Page) {
  const cont = page.getByRole('button', { name: 'Continuer', exact: true })
  const back = page.getByRole('button', { name: 'Retour à l’accueil' })
  await expect(cont.or(back).first()).toBeVisible()
  if (await cont.isVisible()) {
    await cont.click()
    await expect(page.locator('.streak-up')).toBeVisible()
  }
  await back.click()
}
