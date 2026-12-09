// Icône de l'app = la mascotte de la langue apprise (portugais : Sardi la sardine).
// Reprend le dessin de src/ui/Sardi.tsx (figé, sans animation) sur un fond crème.
// Usage : node scripts/gen_app_icon.mjs  → public/icon.svg, icon-192/512.png,
// apple-touch-icon.png et l'icône iPhone (ios/…/AppIcon-512@2x.png).
// Pour une autre langue plus tard : ajouter sa mascotte dans MASCOTS et passer la langue en argument.
import { writeFileSync } from 'node:fs'
import { chromium } from 'playwright'

const INK = '#1b2440'
const BODY = 'M9 61C10.5 49 27 39.5 48 39c15-.4 26 7.5 32.5 17C74 66 61 72.3 46 72.2 27.5 72 9.8 69.4 9 61Z'
const ink = (w) => `stroke="${INK}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"`

const MASCOTS = {
  pt: (w = 2.6) => `
  <g filter="url(#boil)">
    <path d="M77.5 57.2C83.5 51 88.6 44.4 96.2 41c-2.6 7.8-3.9 12-3.4 16.3.4 4.3 1.6 8.5 4.1 15.6C89.2 69.8 83.6 64 77.5 57.2Z" fill="#1436a8" ${ink(w)}/>
    <path d="M43.5 40.6c2.6-6.4 9-9.6 16.8-7.4-2.9 2.1-4 5-3.4 8.1" fill="#ffc21a" ${ink(w)}/>
    <g clip-path="url(#body)">
      <rect x="0" y="30" width="100" height="50" fill="#1f4fe0"/>
      <path d="M0 33h100v13.5C80 44 62 43.6 44 45.2 25 46.8 12 47.6 0 46Z" fill="#1436a8"/>
      <path d="M0 61.5C22 58.6 47 57.4 64 57.7c12 .2 22 1 36 2.4V80H0Z" fill="#fff8e8"/>
      <path d="M8 58.4c20-3 44-4.5 62-3.8 8 .3 14 .9 22 1.8" fill="none" stroke="#9db6ff" stroke-width="2.6" stroke-linecap="round"/>
      <g fill="${INK}" opacity=".85"><circle cx="47" cy="50.2" r="1.5"/><circle cx="53.6" cy="49.4" r="1.3"/><circle cx="60" cy="50" r="1.4"/><circle cx="66.4" cy="51.4" r="1.1"/></g>
    </g>
    <path d="${BODY}" fill="none" ${ink(w)}/>
    <path d="M31.4 46.2c-3.4 5.8-3.7 13.8.2 21" fill="none" ${ink(w * 0.85)}/>
    <path d="M34 62.6c3.6 4.8 7.4 7.9 13.4 8.3-1.4-4.4-5.6-7.8-13.4-8.3Z" fill="#ffc21a" ${ink(w * 0.85)}/>
    <ellipse cx="22.4" cy="62.4" rx="3.6" ry="2.2" fill="#ff6a3d" opacity=".55"/>
    <path d="M19.8 46.3c3.8-.2 6.8 2.8 6.7 6.6-.1 3.7-3 6.5-6.8 6.4-3.7-.1-6.5-3-6.4-6.7.1-3.6 2.9-6.2 6.5-6.3Z" fill="#fff" ${ink(w * 0.8)}/>
    <circle cx="19" cy="53.6" r="3" fill="${INK}"/><circle cx="20.2" cy="51.9" r="1.1" fill="#fff"/>
    <path d="M10.6 62.2c1.9 2.2 4.6 2.9 7.4 1.3" fill="none" ${ink(w * 0.85)}/>
  </g>
  <g filter="url(#boil)" fill="none" stroke="#6f93e8" stroke-width="2.4">
    <circle cx="15" cy="36" r="4"/><circle cx="21" cy="29" r="2.7"/><circle cx="14" cy="25" r="2.1"/>
  </g>`,
}

const lang = process.argv[2] || 'pt'
// rounded: coins arrondis pour le favicon ; l'iPhone arrondit lui-même (image pleine).
const svg = (rounded) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <defs>
    <filter id="boil" x="-15%" y="-15%" width="130%" height="130%">
      <feTurbulence type="fractalNoise" baseFrequency="0.045" numOctaves="2" seed="2" result="n"/>
      <feDisplacementMap in="SourceGraphic" in2="n" scale="1.6" xChannelSelector="R" yChannelSelector="G"/>
    </filter>
    <clipPath id="body"><path d="${BODY}"/></clipPath>
  </defs>
  <rect width="100" height="100" ${rounded ? 'rx="22"' : ''} fill="#fff1cf"/>
  <path d="M0 78c14-4 26 3 40 0s26-5 40-1 14 2 20 1v22H0Z" fill="#ffe2a0"/>
  <g transform="translate(50 51) rotate(-8) scale(1.0) translate(-52 -53)">${MASCOTS[lang]()}</g>
</svg>
`

writeFileSync('public/icon.svg', svg(true))
const browser = await chromium.launch()
const page = await browser.newPage()
const shot = async (size, out, rounded = false, alpha = false) => {
  await page.setViewportSize({ width: size, height: size })
  await page.setContent(`<html><body style="margin:0;background:transparent">${svg(rounded).replace('<svg ', `<svg width="${size}" height="${size}" `)}</body></html>`)
  await page.screenshot({ path: out, omitBackground: alpha })
}
await shot(512, 'public/icon-512.png')
await shot(192, 'public/icon-192.png')
await shot(180, 'public/apple-touch-icon.png')
await shot(1024, 'ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png')
await browser.close()
console.log('icônes Sardi écrites')
