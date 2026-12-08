// Bot « hors ligne » : télécharge l'app, coupe vraiment le réseau (serveur arrêté), ferme et
// relance le navigateur plusieurs fois (comme fermer/rouvrir l'app sur l'iPhone) et vérifie que
// tout marche : accueil, audio, apprentissage, progression, questions au robot gardées puis
// envoyées au retour du réseau, mise à jour automatique après une nouvelle publication.
// Lancer avec : npm run test:offline
import { chromium, devices, expect, test, type BrowserContext, type Page } from '@playwright/test'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { audioHashes, DIST, startServer, type TestServer } from './offline-server'
import { bigNumber, playUntilDone, skipTriage } from './helpers'

const PORT = 4190
const iphone = devices['iPhone 13']
const url = `http://localhost:${PORT}/portugais-pt/`
const GEMINI = 'https://generativelanguage.googleapis.com/**'

test.skip(!existsSync(DIST), 'Construire d’abord : npm run build:pages')
test.describe.configure({ mode: 'serial' })

let profile = ''
let server: TestServer | null = null
const allAudio = audioHashes()
// Première publication : une partie de l'audio seulement ; la suite arrive avec la « v2 ».
const firstAudio = allAudio.slice(0, 900)

async function launch(opts: { offline?: boolean } = {}): Promise<{ ctx: BrowserContext; page: Page; errors: string[] }> {
  const ctx = await chromium.launchPersistentContext(profile, {
    viewport: iphone.viewport,
    userAgent: iphone.userAgent,
    deviceScaleFactor: 1,
    isMobile: true,
    hasTouch: true,
    locale: 'fr-FR',
    serviceWorkers: 'allow',
    offline: opts.offline ?? false,
    permissions: ['microphone'],
    args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'],
  })
  await ctx.addInitScript(() => {
    ;(window as unknown as { __FALA_TEST__: boolean }).__FALA_TEST__ = true
  })
  // Google (Gemini) injoignable par défaut ; chaque test décide.
  await ctx.route(GEMINI, (r) => r.abort('internetdisconnected'))
  const page = ctx.pages()[0] ?? (await ctx.newPage())
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(String(e)))
  return { ctx, page, errors }
}

/** page.evaluate n'a pas de délai maximum : on en impose un pour qu'un blocage soit signalé. */
function within<T>(p: Promise<T>, what: string, ms = 8000): Promise<T> {
  return Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error(`Bloqué : ${what}`)), ms))])
}

/** Onglets du bas (barre fixe : on déclenche le clic directement, l'émulation mobile la croit masquée). */
async function tab(page: Page, name: string) {
  await page.locator('.tabbar').getByRole('button', { name }).dispatchEvent('click')
}

async function gotoSettings(page: Page) {
  await tab(page, 'Réglages')
  await expect(page.getByRole('heading', { name: 'Hors ligne' })).toBeVisible()
}

/** Captures facultatives (FALA_SHOTS=dossier) pour montrer l'écran. */
async function shot(page: Page, name: string) {
  if (process.env.FALA_SHOTS) await page.screenshot({ path: join(process.env.FALA_SHOTS, name + '.png') })
}

const sse = (text: string) => `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] })}\n\n`

test.beforeAll(() => {
  profile = mkdtempSync(join(tmpdir(), 'fala-offline-'))
})
test.afterAll(async () => {
  await server?.close()
  rmSync(profile, { recursive: true, force: true })
})

test('1. en ligne : installation et téléchargement pour le hors ligne', async () => {
  server = await startServer(PORT, firstAudio, 'v1')
  const { ctx, page, errors } = await launch()
  await page.goto(url)
  await expect(page.locator('.big-number')).toBeVisible()
  await page.waitForFunction(() => navigator.serviceWorker.ready.then(() => true))
  await page.reload()
  await page.waitForFunction(() => !!navigator.serviceWorker.controller)
  await gotoSettings(page)
  await page.getByRole('button', { name: /Télécharger pour le hors ligne/ }).click()
  await expect(page.getByText(/Prête hors ligne/)).toBeVisible({ timeout: 60_000 })
  await expect(page.getByText(`ses ${firstAudio.length} enregistrements`, { exact: false })).toBeVisible()
  // La clé Gemini est déjà enregistrée sur le téléphone.
  await page.evaluate(() => localStorage.setItem('fala.geminiKey', 'test-key-0123456789abcdefghij'))
  expect(errors).toEqual([])
  await ctx.close()
})

test('2. relance en mode avion : tout est là, on apprend, on pose des questions au robot', async () => {
  await server?.close()
  server = null
  const { ctx, page, errors } = await launch({ offline: true })
  await page.goto(url)
  expect(await bigNumber(page)).toBe(0)
  await expect(page.getByText(/Hors ligne : tu peux réviser/)).toBeVisible()
  await gotoSettings(page)
  await expect(page.getByText(/Prête hors ligne/)).toBeVisible()
  expect(await within(page.evaluate(async (h) => (await fetch(`audio/${h}.mp3`)).status, firstAudio[0]), 'audio en cache')).toBe(200)
  // Les animations (chargées à part) sont là aussi.
  expect(await within(page.evaluate(async () => (await fetch('anim/party.json')).status), 'animation')).toBe(200)

  await tab(page, 'Accueil')
  await page.getByRole('button', { name: /^(Leçon du jour|Encore une leçon)/ }).click()
  await skipTriage(page)
  await expect(page.locator('.ex-label', { hasText: 'Nouveau mot' })).toBeVisible()

  // Question écrite au robot, sans réseau.
  await page.getByRole('button', { name: 'Poser une question au robot' }).first().click()
  const sheet = page.getByRole('dialog', { name: 'Robô, ton tuteur' })
  await expect(sheet.getByText(/Pas de réseau : pose quand même tes questions/)).toBeVisible()
  await sheet.getByPlaceholder(/Écris ou dicte/).fill('Comment retenir ce mot ?')
  await sheet.getByRole('button', { name: 'Garder' }).click()
  await expect(sheet.getByText('⏳ En attente du réseau')).toBeVisible()

  // Question dictée au micro, sans réseau : l'enregistrement est gardé.
  await sheet.getByRole('button', { name: 'Enregistrer ma question (envoyée plus tard)' }).click()
  await expect(sheet.getByText(/Je t’écoute/)).toBeVisible()
  await page.waitForTimeout(1500)
  await sheet.getByRole('button', { name: 'Terminé' }).click()
  await expect(sheet.getByText('🎤 Question vocale')).toBeVisible()
  await expect(sheet.getByText('2 questions gardées.', { exact: false })).toBeVisible()
  await shot(page, 'robot-hors-ligne')
  await sheet.getByRole('button', { name: 'Fermer' }).click()

  await playUntilDone(page)
  await page.getByRole('button', { name: 'Retour à l’accueil' }).click()
  expect(await bigNumber(page)).toBe(5)
  const card = page.getByRole('region', { name: 'Questions à Robô' })
  await expect(card.getByText('2 en attente')).toBeVisible()
  await expect(card.getByText(/le bouton « Envoyer » apparaîtra/)).toBeVisible()
  await shot(page, 'accueil-hors-ligne')
  expect(errors).toEqual([])
  await ctx.close()
})

test('3. relance avec un réseau « fantôme » (connecté mais rien ne passe)', async () => {
  const { ctx, page, errors } = await launch()
  await page.goto(url)
  expect(await bigNumber(page)).toBe(5)
  // Le robot n'arrive pas à joindre Google : la question est gardée au lieu d'être perdue.
  await tab(page, 'Mots')
  await page.locator('.word-row').first().click()
  await page.getByRole('button', { name: 'Poser une question au robot' }).first().click()
  const sheet = page.getByRole('dialog', { name: 'Robô, ton tuteur' })
  await sheet.getByPlaceholder(/Écris ou dicte/).fill('Un autre exemple ?')
  await sheet.locator('form').getByRole('button', { name: 'Envoyer' }).click()
  await expect(sheet.getByText('⏳ En attente du réseau')).toBeVisible({ timeout: 25_000 })
  await sheet.getByRole('button', { name: 'Fermer' }).click()
  await gotoSettings(page)
  await expect(page.getByText(/Prête hors ligne/)).toBeVisible({ timeout: 15_000 })
  await tab(page, 'Parler')
  await expect(page.getByRole('heading').first()).toBeVisible()
  expect(errors).toEqual([])
  await ctx.close()
})

test('4. retour du réseau + nouvelle version : mise à jour toute seule, puis envoi des questions', async () => {
  server = await startServer(PORT, allAudio, 'v2')
  const { ctx, page, errors } = await launch()
  await page.goto(url)
  expect(await bigNumber(page)).toBe(5)
  // Le nouvel audio et la nouvelle version se téléchargent tout seuls.
  await expect
    .poll(
      () =>
        page.evaluate(async () => {
          const pre = await (await caches.open('fala-app')).match(new URL('precache.json', location.href).href)
          const n = (await (await caches.open('fala-audio')).keys()).length
          return `${pre ? (await pre.json()).builtAt : '-'} ${n}`
        }),
      { timeout: 60_000 },
    )
    .toBe(`v2 ${allAudio.length}`)
  await gotoSettings(page)
  await expect(page.getByText(`ses ${allAudio.length} enregistrements`, { exact: false })).toBeVisible()

  // Google répond : transcription de la question vocale, puis les réponses.
  let calls = 0
  await ctx.unroute(GEMINI)
  await ctx.route(GEMINI, async (r) => {
    calls++
    const body = r.request().postData() ?? ''
    const text = body.includes('inlineData') ? 'Comment on dit « fatigué » ?' : `Réponse numéro ${calls} de **Robô**.`
    await r.fulfill({ status: 200, contentType: 'text/event-stream', body: sse(text) })
  })
  await tab(page, 'Accueil')
  const card = page.getByRole('region', { name: 'Questions à Robô' })
  await card.getByRole('button', { name: 'Envoyer mes questions (3)' }).click()
  const panel = page.getByRole('dialog', { name: 'Mes questions à Robô' })
  await expect(panel).toBeVisible({ timeout: 30_000 })
  await expect(panel.locator('.tutor-msg.model')).toHaveCount(3, { timeout: 30_000 })
  await expect(panel.getByText('Comment on dit « fatigué » ?')).toBeVisible()
  await expect(panel.getByText('Comment retenir ce mot ?')).toBeVisible()
  expect(calls).toBe(4)
  await shot(page, 'reponses-robot')
  // On reprend la conversation avec le robot.
  await panel.getByRole('button', { name: 'Continuer avec Robô' }).first().click()
  await expect(page.getByRole('dialog', { name: 'Robô, ton tuteur' }).locator('.tutor-msg.model')).not.toHaveCount(0)
  expect(errors).toEqual([])
  await ctx.close()
})

test('5. nouvelle relance en mode avion après la mise à jour : tout marche encore', async () => {
  await server?.close()
  server = null
  const { ctx, page, errors } = await launch({ offline: true })
  await page.goto(url)
  expect(await bigNumber(page)).toBe(5)
  await gotoSettings(page)
  await expect(page.getByText(`ses ${allAudio.length} enregistrements`, { exact: false })).toBeVisible()
  expect(await within(page.evaluate(async (h) => (await fetch(`audio/${h}.mp3`)).status, allAudio[allAudio.length - 1]), 'nouvel audio')).toBe(200)
  await tab(page, 'Accueil')
  await page.getByRole('button', { name: /^(Leçon du jour|Encore une leçon)/ }).click()
  await playUntilDone(page)
  await page.getByRole('button', { name: 'Retour à l’accueil' }).click()
  // 3 nouveaux mots, ou 4 le soir (l'heure réelle de la machine de test).
  expect(await bigNumber(page)).toBeGreaterThanOrEqual(8)
  expect(errors).toEqual([])
  await ctx.close()
})
