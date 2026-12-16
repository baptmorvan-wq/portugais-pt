import { expect, test, type Page } from '@playwright/test'
import { writeFileSync } from 'node:fs'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    ;(window as unknown as { __FALA_TEST__: boolean }).__FALA_TEST__ = true
  })
})

const ANSWER = 'Au passé, **vir** est irrégulier : eu vim, tu vieste, ele veio, nós viemos, eles vieram. Exemple : Eu vim a pé. Attention à veio (il est venu) et viu (il a vu).'
const FICHE = {
  titre: 'Vir au passé',
  sous_titre: 'Pretérito perfeito, « je suis venu »',
  tableau: [
    { l: 'eu', pt: 'v[im]' },
    { l: 'tu', pt: 'vi[este]' },
    { l: 'ele / ela / você', pt: 'vei[o]' },
    { l: 'nós', pt: 'vi[emos]' },
    { l: 'eles / elas', pt: 'vi[eram]' },
  ],
  exemples: [{ pt: 'Eu vim a pé.', fr: 'Je suis venu à pied.' }],
  piege: 'veio (il est venu) ≠ viu (il a vu, de ver)',
}

async function fresh(page: Page) {
  await page.goto('/')
  await page.evaluate(() => indexedDB.databases().then((dbs) => Promise.all(dbs.map((d) => indexedDB.deleteDatabase(d.name!)))))
  await page.evaluate(() => localStorage.setItem('fala.geminiKey', 'cle-de-test'))
  await page.goto('/')
  await page.getByRole('button', { name: /Leçon du jour/ }).waitFor()
}

test('appui long sur une explication de Sardi : fiche dessinée, à trous, rangée dans Mes fiches', async ({ page }) => {
  const asked: string[] = []
  await page.route('https://generativelanguage.googleapis.com/**', async (route) => {
    const body = route.request().postData() ?? ''
    const isFiche = body.includes('fiche de révision')
    asked.push(isFiche ? 'fiche' : 'question')
    const text = isFiche ? JSON.stringify(FICHE) : ANSWER
    await route.fulfill({ status: 200, headers: { 'content-type': 'text/event-stream', 'access-control-allow-origin': '*' }, body: `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] })}\n\n` })
  })
  await fresh(page)
  await page.locator('.sardi-fab').click()
  const no = page.getByRole('button', { name: 'Non merci' })
  if (await no.isVisible().catch(() => false)) await no.click()
  await page.locator('.tutor-text').fill('Comment conjuguer vir au passé ?')
  await page.getByRole('button', { name: 'Envoyer' }).click()
  const msg = page.getByTestId('sardi-reponse')
  await expect(msg).toContainText('eu vim')

  // Appui long (pas un simple toucher) : le menu apparaît.
  await msg.click()
  await expect(page.getByRole('menuitem', { name: 'Faire une fiche' })).toHaveCount(0)
  const box = (await msg.boundingBox())!
  await page.mouse.move(box.x + 20, box.y + 15)
  await page.mouse.down()
  await page.waitForTimeout(650)
  await page.mouse.up()
  await page.screenshot({ path: 'test-results/fiche-menu.png' })
  await page.getByRole('menuitem', { name: 'Faire une fiche' }).click()

  const img = page.getByTestId('fiche-image')
  await expect(img).toBeVisible()
  const size = await img.evaluate((el: HTMLImageElement) => [el.naturalWidth, el.naturalHeight])
  expect(size[0]).toBe(1080)
  expect(size[1]).toBeGreaterThan(900)
  expect(asked).toEqual(['question', 'fiche'])
  await page.screenshot({ path: 'test-results/fiche-sardi.png' })
  // Image complète, pour vérifier le dessin.
  const src = await img.getAttribute('src')
  const png = await page.evaluate(async (u) => {
    const b = await fetch(u!).then((r) => r.blob())
    return await new Promise<string>((res) => {
      const r = new FileReader()
      r.onload = () => res(String(r.result))
      r.readAsDataURL(b)
    })
  }, src)
  writeFileSync('test-results/fiche-sardi-image.png', Buffer.from(png.split(',')[1], 'base64'))

  await page.getByRole('tab', { name: 'À trous' }).click()
  await expect(img).toBeVisible()
  await page.screenshot({ path: 'test-results/fiche-a-trous.png' })

  // Enregistrer : téléchargement (pas de partage de fichiers dans ce navigateur de test).
  const dl = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Enregistrer l’image' }).click()
  expect((await dl).suggestedFilename()).toBe('fiche-vir-au-passe-a-trous.png')

  await page.getByRole('button', { name: 'Fermer' }).last().click()
  await page.keyboard.press('Escape')
  await page.goto('/')
  await page.getByRole('button', { name: /Mes fiches · 1/ }).click()
  await expect(page.getByRole('heading', { name: 'Mes fiches' })).toBeVisible()
  await expect(page.locator('.fiche-thumb img')).toBeVisible()
  await page.screenshot({ path: 'test-results/mes-fiches.png' })
  await page.locator('.fiche-thumb').click()
  await expect(page.getByTestId('fiche-image')).toBeVisible()
})


test('Conjugaison : fiche d’une liste de verbes et d’un verbe, sans IA', async ({ page }) => {
  let calls = 0
  await page.route('https://generativelanguage.googleapis.com/**', (route) => {
    calls++
    return route.abort()
  })
  await fresh(page)
  await page.getByRole('button', { name: 'Conjugaison' }).click()
  await page.locator('.fiche-make').getByRole('button', { name: 'passé' }).click()
  const img = page.getByTestId('fiche-image')
  await expect(img).toBeVisible()
  await page.screenshot({ path: 'test-results/fiche-liste.png' })
  await page.getByRole('button', { name: 'Fermer' }).last().click()
  await expect(page.locator('.fiche-make')).toContainText('Mes fiches · 1')

  await page.locator('.cg-row', { hasText: 'fazer' }).first().click()
  await page.getByRole('button', { name: 'Faire une fiche' }).click()
  await expect(img).toBeVisible()
  await page.screenshot({ path: 'test-results/fiche-verbe.png' })
  expect(calls).toBe(0)
})
