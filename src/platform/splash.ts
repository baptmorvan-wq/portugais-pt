// Écran de lancement (dans index.html) : visible dès la première image, retiré en fondu
// quand l'accueil est prêt, pour ne jamais montrer d'écran vide pendant le chargement.
let done = false

export function hideSplash() {
  if (done || typeof document === 'undefined') return
  const el = document.getElementById('splash')
  if (!el) return
  done = true
  el.classList.add('out')
  setTimeout(() => el.remove(), 320)
}
