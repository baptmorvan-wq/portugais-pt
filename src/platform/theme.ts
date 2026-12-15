// Mode jour / nuit choisi dans Réglages, ou automatique comme l'iPhone.
// Tout le style sombre est écrit dans des blocs @media (prefers-color-scheme: dark) : on réécrit
// la condition de ces blocs pour les allumer (nuit) ou les éteindre (jour), sans toucher au CSS.

import { isNativeApp } from './native'

export type ThemeMode = 'auto' | 'light' | 'dark'

const KEY = 'fala-theme'
const DARK = '(prefers-color-scheme: dark)'
const ALWAYS = '(min-width: 0px)'
const NEVER = '(max-width: 0px)'
const original = new WeakMap<CSSMediaRule, string>()

/** Choix enregistré (lu tout de suite au démarrage, avant même la base de données). */
export function savedTheme(): ThemeMode {
  try {
    const v = localStorage.getItem(KEY)
    return v === 'light' || v === 'dark' ? v : 'auto'
  } catch {
    return 'auto'
  }
}

function rewrite(rules: CSSRuleList, mode: ThemeMode) {
  for (const rule of Array.from(rules)) {
    if (rule instanceof CSSMediaRule) {
      let text = original.get(rule)
      if (text === undefined) {
        text = rule.media.mediaText
        if (!text.includes(DARK)) text = ''
        original.set(rule, text)
      }
      if (text) {
        const next = mode === 'auto' ? text : text.split(DARK).join(mode === 'dark' ? ALWAYS : NEVER)
        if (rule.media.mediaText !== next) rule.media.mediaText = next
      }
    }
    if ('cssRules' in rule) rewrite((rule as CSSGroupingRule).cssRules, mode)
  }
}

let current: ThemeMode = 'auto'

function applySheets() {
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      rewrite(sheet.cssRules, current)
    } catch {
      // Feuille d'un autre site : illisible, et sans mode sombre de toute façon.
    }
  }
}

/** Applique le mode et le retient pour la prochaine ouverture. */
export function applyTheme(mode: ThemeMode) {
  current = mode
  try {
    if (mode === 'auto') localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, mode)
  } catch {
    // Stockage indisponible : le choix vaut pour cette ouverture.
  }
  applySheets()
  if (isNativeApp())
    void import('@capacitor/status-bar')
      .then(({ StatusBar, Style }) => StatusBar.setStyle({ style: mode === 'auto' ? Style.Default : mode === 'dark' ? Style.Dark : Style.Light }))
      .catch(() => undefined)
}

/** Au démarrage : applique le choix enregistré, et le réapplique aux styles ajoutés plus tard. */
export function initTheme() {
  applyTheme(savedTheme())
  new MutationObserver(() => current !== 'auto' && applySheets()).observe(document.head, { childList: true })
}
