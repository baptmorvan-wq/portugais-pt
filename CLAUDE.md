# Fala — règles pour chaque changement

## Numéro de version (affiché « V1.2.3 » en haut à gauche de l'accueil)

La version vient de `package.json` (champ `version`, à recopier dans `package-lock.json`).
Chaque PR qui change l'app l'augmente, dans la même PR :

- **Correctif** (bug, réglage, petit ajustement de texte ou de style) : 3e chiffre, `1.2.3` → `1.2.4`.
- **Nouveauté** (nouvel exercice, nouvel écran, nouvelle fonction) : 2e chiffre, 3e remis à 0, `1.2.4` → `1.3.0`.
- **Grosse refonte** (nouvelle direction de l'app, élargissement à toute la langue, refonte visuelle complète) :
  1er chiffre, `1.3.0` → `2.0.0`. Seulement quand Baptiste valide ce saut.

Si `main` a bougé pendant le travail, repartir de la version de `main` et l'augmenter de nouveau
(ne jamais publier deux fois le même numéro).
