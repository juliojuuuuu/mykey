# CrateKey natif — plan d'implémentation

> **Pour les agents :** sous-skill requis : superpowers:subagent-driven-development (recommandé) ou superpowers:executing-plans. Les étapes utilisent des cases `- [ ]`.

**But :** une application Windows CrateKey lancée par double-clic : cœur en C++ (bibliothèque SQLite, dossiers multi-disques, export/import XML Rekordbox, flux audio, plus tard analyse et sets) + fenêtre WebView2 qui affiche l'interface web existante.

**Architecture :** un exécutable `CrateKey.exe` = bibliothèque `ckcore` (sans dépendance à l'interface) + petit serveur HTTP sur `127.0.0.1` (port libre, jeton) qui reprend **les mêmes routes que le site actuel** (`/api/data/[name]`, `/api/paths`, `/api/export`, `/api/audio`, `/api/scan`) + fenêtre WebView2. L'interface web (dossier `app/`) est construite en fichiers statiques et servie par ce serveur : elle n'a presque rien à changer. **L'analyse (BPM, tonalité, énergie) reste dans le navigateur au début** : on la porte en C++ en dernier, avec comparaison.

**Stack :** C++20, CMake, vcpkg (mode manifeste), MSVC 14.44 (Visual Studio 2022 Community, déjà installé), SQLite, cpp-httplib, nlohmann-json, Catch2, FFmpeg, WebView2 (runtime 158 déjà installé).

**Spec :** `docs/superpowers/specs/2026-11-25-cratekey-natif-design.md`

## Contraintes globales
- Windows 11 seulement. Dossier du projet natif : `native/` (dans le dépôt CrateKey).
- Le cœur n'inclut jamais d'en-tête d'interface (WebView2, fenêtre) : `ckcore` se compile et se teste seul.
- Routes et formats JSON **identiques** à ceux du site (contrat lu dans `app/api/data/[name]/route.ts`) : `library` = tableau de morceaux avec `id`, `analysis-cache` = objet empreinte → analyse, `history`, `settings`. `?offset=&limit=` (limite max 5000), `PATCH` par lots (≤ 1000 ajouts, ≤ 5000 retraits).
- Écoute **uniquement** sur `127.0.0.1`, jeton obligatoire. Aucun secret dans git.
- Un disque absent ne supprime rien : les morceaux sont marqués `offline`.
- Chaque tâche longue publie sa progression (`GET /api/jobs/{id}` → `{state, done, total, lines[]}`) et finit par `ok` ou `failed` avec un texte clair.
- Un changement = un commit = un push = une version `vX.Y.Z` avec son journal (`versions/`), vérifié avant ; `git add` fichier par fichier.
- `graphify-out/` jamais dans git.
- Le site Next.js actuel reste intact et utilisable.

## Revue : cas qui risquent de casser
- Nom de fichier avec accents composés/décomposés (`allo\u0308.mp3`) : retrouvé quand même (NFC).
- Chemin de plus de 260 caractères ou avec émoji (`a l’ancienne mamene !!🎬`) : lu et écrit sans erreur (UTF-8 ↔ UTF-16).
- Disque débranché au lancement : l'appli s'ouvre, morceaux grisés, aucune suppression.
- Deux instances lancées : la seconde le dit et s'arrête, une seule écrit dans la base.
- Reprise des 27 260 morceaux : nombre identique avant et après, aucune empreinte perdue.

---

### Tâche 1 : Outils, squelette, fenêtre
**Fichiers :** Créer `native/CMakeLists.txt`, `native/vcpkg.json`, `native/core/{server.hpp,server.cpp}`, `native/app/main.cpp`, `native/tests/health_test.cpp`.
**Interfaces :** Produit `ck::Server(std::string token)`, `uint16_t start()` (port libre sur 127.0.0.1), `void stop()` ; route `GET /api/health` → `{"ok":true}` (401 sans jeton).
- [ ] Étape 1 : installer CMake (`winget install Kitware.CMake`) et vcpkg (clone + bootstrap dans `C:\vcpkg`, variable `VCPKG_ROOT`) ; lire avant, noter dans `devia/infra/skills-installes.md`. Vérif : `cmake --version`, `vcpkg version`.
- [ ] Étape 2 : test Catch2 `health_route_requires_token` : sans jeton → 401, avec jeton → 200 et `ok:true`. Le lancer : échec attendu (rien n'existe).
- [ ] Étape 3 : `ck::Server` avec cpp-httplib, écoute `127.0.0.1` port 0. Test au vert.
- [ ] Étape 4 : `main.cpp` ouvre une fenêtre WebView2 qui charge `http://127.0.0.1:<port>/?t=<jeton>` ; instance unique par mutex nommé. Vérif à la main : double-clic → fenêtre « CrateKey » avec « ok ».
- [ ] Étape 5 : version v0.12.0 (journal, README, DEVLOG), commit, push.

### Tâche 2 : Bibliothèque SQLite + reprise des données
**Fichiers :** Créer `native/core/{library.hpp,library.cpp,migrate.cpp}`, `native/tests/library_test.cpp`.
**Interfaces :** Consomme `ck::Server` (tâche 1). Produit `ck::Library(path)`, `size_t count()`, `std::vector<json> page(size_t offset, size_t limit)`, `void apply(json upserts, std::vector<std::string> removes)`, `size_t importLots(std::filesystem::path dataDir)` ; routes `GET/PATCH /api/data/library`, `GET/PUT /api/data/analysis-cache|history|settings`.
- [ ] Étape 1 : tests `upsert_then_page_returns_same_json`, `remove_deletes`, `import_lots_keeps_every_track` (dossier de 3 lots de test : compte et empreintes identiques), `reject_track_without_id`.
- [ ] Étape 2 : table `tracks(id TEXT PRIMARY KEY, json TEXT, file_path TEXT, offline INTEGER)` ; le JSON du morceau est stocké tel quel (aucune perte de champ).
- [ ] Étape 3 : routes `/api/data/*` au contrat du site. Test de bout en bout : `GET ?offset=0&limit=200` sur la vraie copie des données → 200 morceaux.
- [ ] Étape 4 : `importLots` lit `data/library/lot-*.json` (`{"entries":[{"k","v"}]}`) ; **vérifier 27 260 avant = 27 260 après** sur les vraies données (copie, jamais l'original).
- [ ] Étape 5 : v0.12.1, documentation, commit, push.

### Tâche 3 : Dossiers de musique multi-disques, chemins retrouvés
**Fichiers :** Créer `native/core/{folders.hpp,folders.cpp,relink.hpp,relink.cpp,jobs.hpp,jobs.cpp}`, `native/tests/{folders_test.cpp,relink_test.cpp}`.
**Interfaces :** Consomme `ck::Library`. Produit `ck::Folders` (`add(path)`, `remove(path)`, `list()` avec `online` par disque), `ck::relinkPlan(missing, files)` (même résultat que `lib/relink.ts`), `ck::Jobs` (`start(fn) -> id`, `get(id)`), routes `POST /api/paths` (`check`, `find`), `POST /api/scan`, `GET /api/jobs/{id}`.
- [ ] Étape 1 : `relink_test.cpp` = port exact de `tests/relink.test.ts` (mêmes fichiers, mêmes attentes : départage par taille, casse ignorée, ambigu, absent). Échec attendu.
- [ ] Étape 2 : `relinkPlan` ; en plus, **comparer avec le TypeScript** sur les vraies données : 19 914 retrouvés / 438 absents / 207 ambigus (chiffres vus le 25/11/2026 sur `F:/music`).
- [ ] Étape 3 : `Folders` + marquage `offline` au lancement (un disque absent grise, ne supprime pas) ; test avec un dossier temporaire supprimé puis recréé.
- [ ] Étape 4 : `Jobs` (progression, résultat `ok`/`failed`) ; test `job_reports_progress_then_result`.
- [ ] Étape 5 : v0.12.2, documentation, commit, push.

### Tâche 4 : Export et import XML Rekordbox
**Fichiers :** Créer `native/core/rekordbox.{hpp,cpp}`, `native/tests/rekordbox_test.cpp`, `native/tests/golden/rekordbox-sample.xml`.
**Interfaces :** Produit `std::string ck::generateRekordboxXml(tracks, sets, opts)`, `ParsedLibrary ck::parseRekordboxXml(std::string)`, `POST /api/export` (lance un job : vérification des chemins par blocs de 1 000, création, écriture ; `skipMissing` = « Ignorer »).
- [ ] Étape 1 : test d'or : le XML C++ est **octet pour octet** celui de `lib/rekordbox/index.ts` sur `sample/rekordbox.xml` (mêmes attributs `Inizio/Bpm/Metro/Battito`, `Location` en `file://localhost/`, encodage `%XX`, `:` conservé).
- [ ] Étape 2 : implémenter ; ajouter `export_blocks_when_file_missing` et `export_skips_missing_when_asked`.
- [ ] Étape 3 : vérif réelle : exporter la vraie bibliothèque, importer le XML dans Rekordbox, exporter vers la clé. **À voir par le propriétaire.**
- [ ] Étape 4 : v0.12.3, documentation, commit, push.

### Tâche 5 : Interface statique, page Paramètres, flux audio
**Fichiers :** Modifier `next.config.mjs` (sortie statique pour le natif), créer `app/parametres/page.tsx` ; créer `native/core/audio_route.cpp`, `native/tests/audio_route_test.cpp`.
**Interfaces :** Produit `GET /api/audio?path=` avec en-tête `Range` (lecture partielle, `206`), refusé hors des dossiers déclarés ; la page Paramètres liste les dossiers par disque (en ligne / hors ligne), ajoute ou retire un dossier, lance « Vérifier / Retrouver » avec la fenêtre de progression.
- [ ] Étape 1 : **essai de faisabilité d'abord** : le site se construit-il en export statique (`output: "export"`) sans les routes serveur ? Si non, lister ce qui bloque (`app/page.tsx` est un composant serveur) et décider avec le propriétaire avant de continuer.
- [ ] Étape 2 : test `audio_range_returns_206_and_refuses_outside_folders`.
- [ ] Étape 3 : implémenter ; vérif réelle : lecture d'un morceau dans la fenêtre, passage au milieu du morceau.
- [ ] Étape 4 : page Paramètres ; test dans le vrai Chrome en 390 px puis 1280 px (agent `testeur-navigateur`).
- [ ] Étape 5 : v0.12.4, documentation, commit, push.

### Tâche 6 : Analyse portée en C++ *(à re-planifier après les tâches 1 à 5)*
Porter `lib/analysis/` (décodage FFmpeg, BPM, tonalité Camelot, énergie, grille, empreinte) ; **critère** : mêmes BPM et tonalité que l'existant (`analyzerVersion` 3) sur les mêmes fichiers, écarts listés. Progression par morceau, annulable.

### Tâche 7 : Sets automatiques et listes auto en C++ *(idem)*
Porter `lib/setgen.ts`, `lib/autolists.ts`, `lib/sequencer`. Test d'or sur graine fixe.

### Tâche 8 : Installateur *(idem)*
Paquet à double-clic (ou dossier portable), raccourci, icône. Web-app distante : hors plan, à concevoir ensuite.

## Autocontrôle
- Couverture du design : fenêtre native (1), bibliothèque 100 000 et multi-disques (2, 3), Paramètres (5), Rekordbox XML + suivi + « Ignorer » (4), lecteur (5, flux), analyse et sets (6, 7), web-app plus tard (API locale et jeton : contraintes globales). Lecture de la collection Rekordbox en lecture seule : repoussée, comme dans le design.
- Noms cohérents d'une tâche à l'autre (`ck::Library`, `ck::Jobs`, `relinkPlan`). Les tâches 6 à 8 n'ont volontairement pas de pas-à-pas : elles dépendent de ce que les tâches 1 à 5 apprennent.
