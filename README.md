# Fala · apprendre le portugais européen

Application web installable (PWA) pour apprendre le **portugais du Portugal (pt-PT)** : vocabulaire utile, révisions espacées, écoute et oral. Interface et explications en français.

## Ce que fait l'app

- **Découverte mot par mot** : français → portugais, exemple traduit, audio normal et ralenti, puis un exercice immédiat.
- **Pas de quota** : 5, 10, 20 mots ou « sans limite ». On peut s'arrêter à tout moment, la session reprend exactement au même endroit.
- **Révisions automatiques (FSRS)** : chaque session commence par les mots à réviser, les plus difficiles d'abord. Un mot appris aujourd'hui revient le lendemain ; un mot raté revient vite ; un mot maîtrisé revient de moins en moins souvent, sans disparaître.
- **Leçons d'entraînement à volonté** : une fois les révisions faites, « Lancer une leçon » fait retravailler 10 mots déjà appris (les plus fragiles d'abord), autant de fois qu'on veut dans la journée. Elles ne touchent pas au planning des révisions : une réussite en leçon ne compte pas comme rappel prouvé pour les niveaux Long terme / Maîtrisé, et les mots qui attendent un long écart sont laissés de côté (`src/core/practice.ts`).
- **Exercices adaptatifs, presque sans clavier** : reconnaître, retrouver le mot, écouter, compléter une phrase, remettre dans l'ordre, associer, conjugaison, prononcer. La saisie au clavier est rare et réservée aux mots bien connus.
- **Synonymes acceptés** (ex. zangado / chateado), accents oubliés tolérés et signalés.
- **Conversations** de difficulté croissante (A1 → B1), réponses à choisir ou à dire.
- **Progression simple** : mots appris, maîtrisés, en cours, à réviser, série de jours, courbe sur 30 jours.
- **Données sur le téléphone** (IndexedDB), export/import JSON, export CSV, ajout de mots perso par CSV.
- **Hors ligne complet** : Réglages › Hors ligne › Télécharger. Tout reste sur le téléphone après fermeture et se complète tout seul dès qu'il y a du réseau (nouveaux mots, nouvelle version, publiée en « tout ou rien »).
- **Robot sans réseau** : les questions (écrites ou dictées) sont gardées dans une file ; au retour du réseau, « Envoyer mes questions » sur l'accueil transcrit, envoie et range les réponses.

## Architecture

```
content/            Sources du contenu (Python) → public/data/*.json
  vocab_base.py       mots et expressions, par priorité
  conjugaisons.py     formes conjuguées des 17 verbes prioritaires
  dialogues.py        conversations
  build.py            génère le catalogue JSON + la liste des textes audio
public/data/        Catalogue chargé à l'exécution (packs.json liste les fichiers)
public/audio/       MP3 pré-générés (voix neuronales pt-PT), nommés par hash du texte
scripts/gen_audio.py  génération de l'audio manquant (edge-tts, gratuit)
src/core/           Logique pédagogique pure, testée : FSRS, moteur de session, exercices, comparaison des réponses
src/data/           Base locale (Dexie/IndexedDB), accès aux données, sauvegardes
src/platform/       Audio, reconnaissance vocale, enregistrement, sons, vibrations
src/ui/             Écrans React
tests/unit/         Tests Vitest (révisions, session, sauvegarde, catalogue)
tests/e2e/          Parcours complets dans un navigateur au format iPhone (Playwright)
```

- **React + TypeScript + Vite**, sans serveur. Le cœur (`src/core`) ne dépend pas de l'interface : il pourra être réutilisé dans une app native (Capacitor ou React Native).
- **ts-fsrs 5.4.2** (épinglé : la v6 change d'API). La répétition à court terme est gérée par le moteur de session, FSRS gère les jours.
- **Catalogue extensible sans recompiler** : ajouter un fichier JSON dans `public/data/` et le déclarer dans `packs.json`. Chaque entrée a un identifiant stable à ne jamais changer.

## Ajouter du vocabulaire

1. Ajouter des lignes dans `content/vocab_base.py` (ou un nouveau pack JSON).
2. `npm run contenu` pour régénérer le catalogue.
3. Pousser sur `main` : la publication génère l'audio manquant et met l'app en ligne.

Ou directement depuis l'app : Réglages › Ajouter mes propres mots (CSV `francais;portugais;exemple_pt;exemple_fr;themes;niveau`).

## Lancer en local

```bash
npm install
npm run dev          # http://localhost:5173
npm test             # tests unitaires
npm run build && npm run test:e2e   # parcours complets
npm run test:offline                # bot hors ligne : télécharge, coupe le réseau, ferme/relance 5 fois
pip install edge-tts && npm run audio   # audio (nécessite Internet)
```

## Installer sur l'iPhone

1. Ouvrir l'adresse de l'app dans **Safari**.
2. Bouton **Partager** › **Sur l'écran d'accueil** › vérifier que « Ouvrir comme app web » est activé › **Ajouter**.
3. Ouvrir l'app depuis l'icône **Fala**. Les données de Safari et de l'app installée sont séparées : utiliser l'app installée.

## Limites connues (iOS) et solutions

- **Vibrations** : Safari sur iPhone ne permet pas de faire vibrer depuis une app web (l'astuce connue a été bloquée en iOS 26.5). Rien n'est simulé ; le réglage fonctionne sur Android.
- **Reconnaissance vocale** : elle passe par la dictée d'Apple et peut ne rien renvoyer (bug WebKit connu, surtout après une lecture audio). L'app impose un délai de 8 s puis propose l'enregistrement : tu réécoutes ta voix et le modèle, et tu juges toi-même. La reconnaissance vérifie les mots, pas l'accent.
- **Voix** : fichiers MP3 générés avec les voix neuronales pt-PT de Microsoft (Raquel, Duarte) via `edge-tts`, gratuit mais non officiel. Si un fichier manque, l'app utilise la voix pt-PT de l'iPhone (Réglages › Accessibilité › Contenu énoncé › Voix › Portugais (Portugal)).
- **Hors ligne** : l'app installée sur l'écran d'accueil garde ses fichiers (iOS n'applique pas aux apps installées l'effacement des données au bout de 7 jours). iOS peut tout de même vider ce cache si le téléphone manque de place, ou si on supprime l'app de l'écran d'accueil : il suffit alors de retélécharger. Le robot (Gemini) a besoin du réseau : sans réseau ses questions attendent dans la file. La reconnaissance vocale des exercices passe par la dictée d'Apple : sans réseau elle peut ne pas répondre, l'enregistrement prend alors le relais.
- **Synchronisation entre appareils** : pas encore ; utiliser l'export/import (par ex. via iCloud Drive).

## Crédits

FSRS (ts-fsrs, MIT). Ordre du vocabulaire vérifié avec FrequencyWords (Hermit Dave, CC BY-SA 4.0). Conjugaisons contrôlées avec UniMorph « por » (données du Wiktionnaire, CC BY-SA 3.0), extrait dans `content/unimorph_por.tsv`. Voix : Microsoft Edge TTS. Police : Fredoka (OFL). Animations : Noto Emoji Animation, Google (CC BY 4.0). Sons d’interface : kit SND (snd.dev, Ayako Taniguchi et INDUSTRIAL JP), utilisation gratuite.
