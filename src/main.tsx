import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/fredoka'
import './index.css'
import './theme.css'
import App from './App'
import { initTheme } from './platform/theme'

// Mode jour / nuit choisi dans Réglages, appliqué avant le premier affichage.
initTheme()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// Taille fixe : Safari ignore parfois user-scalable=no, on bloque aussi le pincement à la main.
for (const type of ['gesturestart', 'gesturechange', 'gestureend']) {
  document.addEventListener(type, (e) => e.preventDefault(), { passive: false })
}
document.addEventListener(
  'touchmove',
  (e) => {
    if (e.touches.length > 1 || ((e as TouchEvent & { scale?: number }).scale ?? 1) !== 1) e.preventDefault()
  },
  { passive: false },
)

// Service worker (réseau d'abord) : l'app reste à jour, avec un repli hors ligne.
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js').catch(() => undefined)
  })
  // L'app s'ouvre depuis le cache (instantané) ; une nouvelle version se télécharge en arrière-plan.
  // Quand elle est prête, on la charge au prochain retour dans l'app, si aucun exercice n'est en cours.
  const hadController = !!navigator.serviceWorker.controller
  let updateReady = false
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController) updateReady = true
  })
  document.addEventListener('visibilitychange', () => {
    if (updateReady && document.visibilityState === 'visible' && document.querySelector('.tabbar')) location.reload()
  })
}
