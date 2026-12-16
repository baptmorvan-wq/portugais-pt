// Images de Sardi jointes aux notifications de l'app iPhone (public/notif/*.png).
// Même dessin que dans l'app (src/ui/Sardi.tsx), sur fond transparent.
// Usage : node scripts/gen_notif_images.mjs
import { createServer } from 'vite'
import { chromium } from 'playwright'

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' })
const { Sardi } = await vite.ssrLoadModule('/src/ui/Sardi.tsx')
const { createElement } = await import('react')
const { renderToStaticMarkup } = await import('react-dom/server')
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 300, height: 300 }, deviceScaleFactor: 1 })
for (const [mood, name] of [
  ['angry', 'sardi-fachee'],
  ['idle', 'sardi'],
]) {
  const svg = renderToStaticMarkup(createElement(Sardi, { size: 300, mood, bubbles: false }))
  await page.setContent(`<body style="margin:0;background:transparent">${svg}</body>`)
  await page.locator('svg').screenshot({ path: `public/notif/${name}.png`, omitBackground: true, animations: 'disabled' })
  console.log(`public/notif/${name}.png`)
}
await browser.close()
await vite.close()
