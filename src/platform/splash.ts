// Écran de démarrage (dans index.html) : Sardi arrive à la nage dès la première image ;
// retiré en fondu quand l'accueil est prêt, mais pas avant qu'elle soit arrivée (sinon saccadé).
const ARRIVAL_MS = 950
let done = false

export function hideSplash() {
  if (done || typeof document === 'undefined') return
  const el = document.getElementById('splash')
  if (!el) return
  done = true
  const wait = Math.max(0, ARRIVAL_MS - performance.now())
  setTimeout(() => {
    el.classList.add('out')
    setTimeout(() => el.remove(), 340)
  }, wait)
}
