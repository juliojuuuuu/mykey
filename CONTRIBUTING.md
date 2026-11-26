# Contribuer à MyKey

Merci de t'intéresser à MyKey ! Le projet est jeune et tout le monde peut aider, même sans coder.

## Sans coder
- **Tester sur ta musique** et dire ce qui est faux ou confus.
- **Signaler un rangement mal compris** : copie l'arborescence (quelques dossiers suffisent) et ce que MyKey a affiché dans « Ma musique ».
- **Améliorer les textes** de l'interface (`app/`, `components/`), de l'aide (`app/guide/page.tsx`), du README ou du site (`site/`).
- **Traduire** (le projet est en français ; une version anglaise est bienvenue).

## En codant
Idées prêtes à prendre (voir aussi « État réel » dans le `README.md`) :
- Bouton « Parcourir » (fenêtre de choix de dossier) dans le cœur C++ (`native/`).
- Noms de conteneurs réglables (aujourd'hui `Artist`, `playlist`, `sets`, `music`, `singles` sont fixes : `lib/structure.ts`).
- Copie renommée et écriture des tags MP3 dans l'application native.
- Analyse en C++ (aujourd'hui Essentia.js dans la fenêtre intégrée).
- Installateur, icône, signature du programme.
- Portage Mac ou Linux (le cœur utilise l'API Windows).

## Construire et tester
Prérequis : Windows 10/11, Visual Studio avec les outils C++, CMake, vcpkg (`VCPKG_ROOT`), Node.js.

```
npm install
npx tsc --noEmit
npx vitest run                              # tests de l'interface
node scripts/build-static-native.mjs        # interface statique -> native/web
cmake -S native -B native/build -DCMAKE_TOOLCHAIN_FILE=%VCPKG_ROOT%/scripts/buildsystems/vcpkg.cmake
cmake --build native/build --config Release
native\build\Release\ck_tests.exe           # tests du cœur
node scripts/package-native.mjs V5          # dossier + zip de la bêta
```

## Règles du projet
- **Un changement = un commit = une version** avec son journal (`versions/vX.Y.Z.md` : ce qui change, tests, ce qui reste à vérifier, incidents).
- **Les tests d'abord** : un test doit échouer avant d'écrire le code qui le fait passer.
- **Honnêteté** : ne jamais écrire qu'une chose marche si on ne l'a pas vue ; écrire « non vu » ou « cause inconnue ». Le README contient un tableau d'état réel à tenir à jour.
- **Données personnelles** : aucune vraie donnée (bibliothèque, chemins, noms) dans le dépôt, les captures ou les tests. Les morceaux d'illustration sont inventés.
- **Aucune suppression de fichier de musique, jamais** : MyKey lit les fichiers de l'utilisateur mais n'en écrit, n'en renomme et n'en supprime aucun.
- Écrire le C++ et les tests avec un éditeur (les antislash de Windows se perdent facilement dans un shell).

## Licence
La licence du projet est à confirmer par l'auteur (voir `docs/LICENCE.md`). En contribuant, tu acceptes que ta contribution soit publiée sous la licence choisie.
