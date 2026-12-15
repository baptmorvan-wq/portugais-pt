import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    ;(window as unknown as { __FALA_TEST__: boolean }).__FALA_TEST__ = true
  })
})

test('Réglages : pas de glissement de côté, mode jour oui / non / auto', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await page.goto('/')
  await page.getByRole('button', { name: 'Réglages', exact: true }).click()
  const width = () => page.evaluate(() => [document.documentElement.clientWidth, document.documentElement.scrollWidth])
  const [w, sw] = await width()
  expect(sw).toBe(w)

  const bg = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor)
  const light = await bg()
  const mode = page.locator('.setting', { hasText: 'Mode jour' })
  await mode.getByRole('button', { name: 'Non', exact: true }).click()
  const dark = await bg()
  expect(dark).not.toBe(light)

  // Le choix tient après une réouverture.
  await page.reload()
  await expect.poll(bg).toBe(dark)
  await page.getByRole('button', { name: 'Réglages', exact: true }).click()
  await expect(mode.getByRole('button', { name: 'Non', exact: true })).toHaveAttribute('aria-pressed', 'true')

  await mode.getByRole('button', { name: 'Oui', exact: true }).click()
  await expect.poll(bg).toBe(light)
  // Auto suit le téléphone.
  await page.emulateMedia({ colorScheme: 'dark' })
  await expect.poll(bg).toBe(light)
  await mode.getByRole('button', { name: 'Auto', exact: true }).click()
  await expect.poll(bg).toBe(dark)
})
