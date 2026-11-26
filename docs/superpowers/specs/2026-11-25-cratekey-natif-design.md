# CrateKey natif — design (brouillon à approuver)

## Intention
Le propriétaire veut une **vraie application Windows indépendante** pour gérer sa musique sur son PC, « comme Spotify ou Apple Music » : un espace simple, un vrai lecteur, une page Paramètres pour déclarer ses dossiers de musique (plusieurs disques durs), un lien direct avec Rekordbox, les sets automatiques. Plus tard, peut-être : une web-app pour gérer la musique à distance. Aujourd'hui CrateKey est un site local (Next.js) qu'il faut lancer ; l'objectif est le double-clic.

## Objectifs
- Application native, lancée par double-clic, sans serveur à démarrer ni navigateur.
- Bibliothèque de 17 000 puis 100 000 morceaux, sur plusieurs disques ; un disque absent ne casse rien (morceaux grisés, pas supprimés).
- Page Paramètres : dossiers de musique (ajout/retrait, par disque), détection d'un dossier déplacé.
- Rekordbox : export XML en un clic, avec vérification des fichiers et suivi de progression (barre, fenêtre « Réussi / Échec », option « Ignorer »), comme la v0.11.3.
- Sets automatiques, analyse (BPM, tonalité Camelot, énergie, grille), cues, listes auto : mêmes résultats que la version actuelle.
- Lecteur indépendant : lecture de MP3, FLAC, WAV, AIFF, M4A.
- Chaque tâche longue (analyse, scan, export) montre sa progression et finit par un résultat clair.

## Non-objectifs
- Pas d'écriture dans la base interne de Rekordbox (chiffrée, non documentée, risque de corruption).
- Pas de Mac ni Linux en v1.
- La web-app à distance n'est pas construite en v1 ; on la **permet** seulement par l'architecture.

## Anti-objectifs (échec même si « ça marche »)
- Des chemins faux dans le XML (cause du bug de la v0.11.1) ; un export qui ne dit pas s'il a réussi.
- Perdre les analyses, sets et cues déjà faits.
- Une application lourde ou lente à ouvrir sur 100 000 morceaux.

## Approches envisagées
1. **Qt 6 (C++) + FFmpeg + SQLite** : tout en C++, interface de lecteur soignée ; le plus long.
2. **Dear ImGui + miniaudio** : rapide et léger, mais allure d'outil technique.
3. **Cœur C++ + interface web actuelle dans WebView2** : le plus rapide, mais l'interface reste du web.

**Choix du propriétaire : un mélange de 1 et 3.** Interprétation (mon choix, à corriger) :
- **Cœur en C++**, sans aucune dépendance à l'interface : bibliothèque (SQLite), lecture/décodage (FFmpeg), analyse (BPM, tonalité, énergie, grille), génération de sets, export XML, import XML.
- Le cœur expose une **API locale** (HTTP sur 127.0.0.1, avec jeton) : c'est ce qui permettra plus tard la web-app à distance sans rien réécrire.
- **Fenêtre de l'application = WebView2** qui affiche l'interface web existante (React), branchée sur cette API. Pas de Qt en v1.
- Si l'interface web se révèle insuffisante pour le « vrai lecteur », une interface Qt pourra remplacer la fenêtre plus tard, car le cœur ne change pas.

## Contraintes
- Windows 11. Aucun compilateur C++ ni CMake dans le PATH aujourd'hui (un dossier Visual Studio 2022 existe, contenu à vérifier) : installation des outils nécessaires (CMake, outils de compilation MSVC, vcpkg) **autorisée d'office** par la règle du propriétaire (lire avant, tester, noter dans `infra/skills-installes.md`).
- Dépendances de code nouvelles (FFmpeg, SQLite, WebView2, une bibliothèque HTTP) : règle « pas de nouvelle dépendance sans en parler » → **ce document sert d'accord** si approuvé ; la liste exacte est à confirmer au plan.
- Les analyses actuelles (≈ 1 600 lignes TypeScript : décodage navigateur, grille, empreinte) sont à **porter** ; résultats à comparer avec l'existant sur les mêmes fichiers.
- Données actuelles à reprendre : `data/library/lot-*.json` (27 260 morceaux), sets, réglages.

## Décisions du propriétaire
- C++. Mélange des approches 1 et 3. Barres et fenêtres de progression partout où une tâche est longue.

## Mes choix (à corriger)
- Rekordbox : **XML seulement** ; lecture seule de la collection Rekordbox en option plus tard.
- Base de données : SQLite (un fichier), pas de JSON par lots.
- Le site actuel reste utilisable pendant la construction ; le natif ne remplace rien tant qu'il n'est pas à égalité.

## Ordre de construction proposé (laissé au plan)
1. Outils + squelette (fenêtre WebView2 + cœur C++ qui répond).
2. Bibliothèque : dossiers multi-disques, scan, SQLite, reprise des données actuelles.
3. Export XML + vérification des chemins + suivi (déjà vécu, à refaire côté C++).
4. Lecteur (FFmpeg).
5. Analyse portée et comparée à l'existant ; sets automatiques.
6. Plus tard : web-app distante.

## Reste au constructeur
Choix de la bibliothèque HTTP et de la bibliothèque de lecture audio ; format exact de l'API ; plan de reprise des données.
