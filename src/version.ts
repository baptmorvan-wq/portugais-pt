declare const __APP_VERSION__: string

/** Version de Fala (package.json), affichée en haut à gauche de l'accueil. */
export const APP_VERSION: string = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '0.0.0'
