> **Ce projet s'appelle MyKey depuis le 25/11/2026** (ex-CrateKey). L'ancienne version web est archivée dans `devia/archive/CrateKey/`. La bêta native est dans `native/dist/MyKey-beta/` (`node scripts/package-native.mjs`). Le texte ci-dessous décrit encore l'ancienne version web ; l'état de la version native est dans le tableau « Application native C++ ».

# CrateKey

**Prépare tes clés USB DJ sans y passer la nuit.**

Tu déposes tes morceaux. CrateKey écoute chacun d'eux (BPM, tonalité, énergie, volume, structure), te propose un ordre de passage qui s'enchaîne bien, pose les cues pour toi, puis génère un fichier `rekordbox.xml` que tu importes dans Rekordbox. C'est Rekordbox qui exporte ensuite vers la clé.

Tout tourne **sur ton ordinateur** : aucun fichier audio ne part vers internet et il n'y a pas de base de données (juste des fichiers JSON dans `data/`). En version en ligne (bêta sur invitation, `cratekey.julioju.com`), tu te connectes avec un compte et seuls les résultats d'analyse sont enregistrés sur ton compte.

> ⚠️ **État honnête : projet jeune.** L'analyse et l'interface tournent pour de vrai (testé avec 125 morceaux dans un navigateur), mais **le XML n'a pas encore été importé dans un vrai Rekordbox**. Voir le tableau « Ce qui marche vraiment » plus bas avant de faire confiance à une clé pour une soirée.

---

## Ce que ça fait

| Écran | Ce que tu y fais |
|---|---|
| **Import** | Tu indiques un dossier (ou tu glisses des fichiers). File d'analyse avec progression, plusieurs morceaux en parallèle. Un morceau déjà analysé n'est jamais re-calculé (cache). |
| **Bibliothèque** | Tableau triable/filtrable, édition directe de tous les champs, forme d'onde avec sections colorées, pré-écoute, roue Camelot cliquable, correction BPM (×2, ÷2, saisie), décalage de la grille, validation des cues avant export. |
| **Set** | Règles réglables (harmonie Camelot, écart BPM max, courbe d'énergie, durée cible, morceaux d'ouverture/clôture épinglés), ordre proposé, badge vert/orange/rouge par transition avec la raison, point de mix conseillé, type de transition, compatibilité mashup, morceau « pont » si deux titres sont incompatibles. Réordonnancement par glisser-déposer avec badges recalculés en direct. |
| **Export** | `rekordbox.xml` (collection, grille, cues, playlists `/SETS`, `/BPM`, `/KEY`, `/ENERGIE`), playlist M3U8, copie renommée (`01 - Artiste - Titre [128 8A].mp3`), écriture des tags MP3, fiche de set PDF, vérification pour ta platine (formats, fréquences, chemins), comparaison de deux versions d'une clé. |

## Windows et Mac

CrateKey vise les deux systèmes. **Windows** : utilisé et testé. **Mac** : le code et les tests couvrent les chemins Mac (`/Users/…`, `/Volumes/…`), le raccourci `~`, les noms accentués et le guide, mais **rien n'a encore été essayé sur un vrai Mac** (navigateur Safari, Chrome ou Edge sur macOS, Rekordbox Mac). Si quelque chose se passe autrement sur ton Mac, dis-le. Sur Mac, ouvre un Terminal pour les commandes ci-dessous (Node.js s'installe depuis nodejs.org ou avec Homebrew : `brew install node`).

## Installation

Il faut [Node.js](https://nodejs.org) 20 ou plus, et **Chrome ou Edge** (pour le décodage audio).

```bash
git clone <ce dépôt> CrateKey
cd CrateKey
npm install
npm run build
npm start -- -p 3100     # puis ouvre http://localhost:3100
```

Pour développer : `npm run dev`. Pour lancer les tests : `npm test`.

## Utilisation en 5 minutes

1. **Import** : colle le chemin d'un dossier de musique (ex. `D:\Musique\Soiree`) → *Scanner et analyser*. Compte environ 5 à 15 secondes par morceau et par worker ; les titres déjà vus passent instantanément.
2. **Bibliothèque** : regarde les morceaux marqués **« à vérifier »** (confiance faible) et corrige-les. Clique un morceau pour écouter, voir ses cues, ajuster la grille.
3. **Set** : choisis ta courbe d'énergie, clique *Générer l'ordre de passage*, ajuste à la main.
4. **Export** : *Exporter rekordbox.xml*.
5. **Dans Rekordbox** : *Préférences > Avancé > Base de données > rekordbox xml* → indique le fichier. Les playlists apparaissent dans l'arborescence « rekordbox xml » ; glisse-les dans ta collection, puis exporte vers la clé comme d'habitude.
6. Un fichier d'exemple à tester d'abord : [`sample/rekordbox.xml`](sample/rekordbox.xml) (10 vrais morceaux analysés par CrateKey).

> CrateKey **n'écrit jamais** les fichiers internes de la clé (`export.pdb`, ANLZ) : ce format n'est pas documenté officiellement et une erreur rendrait la clé illisible sur les platines. On passe uniquement par le XML officiel.

## Ce qui marche vraiment (état au 14/11/2026)

Légende : ✅ vu fonctionner · 🧪 couvert par des tests automatiques seulement · ❓ écrit mais jamais essayé en vrai · ❌ absent

| Fonction | État | Détail |
|---|---|---|
| Import d'un dossier + analyse dans le navigateur (Web Workers + essentia.js WASM) | ✅ | Testé sur ~125 morceaux dans Chrome. Formats : MP3, WAV 16/24 bits, AIFF PCM vus ; FLAC et M4A non essayés |
| Cache d'analyse (`data/analysis-cache.json`) | ✅ | Vu : les morceaux déjà analysés reviennent instantanément |
| Dépôt de fichiers par glisser-déposer sur l'écran Import | ✅ | Vrais évènements `drop` rejoués dans Chrome : nouveau fichier ajouté ; le même fichier re-déposé est reconnu et **garde tes corrections** (BPM, tonalité, énergie, grille, cues, titre). Sans « dossier racine », le XML n'aura que des noms de fichiers. |
| BPM précis au 0,1 | ✅ / 🧪 | Retrouve exactement le tempo et la position du 1er temps sur des signaux de test (≤ 3 ms d'erreur). Sur ta vraie musique les valeurs sont propres (160, 165, 175…) mais **sans vérité terrain** pour les comparer. |
| Détection ×2 / ÷2 + correction manuelle | ✅ | Boutons ×2 / ÷2 / saisie dans la bibliothèque |
| Tonalité classique + Camelot | ✅ / ❓ | Conversion testée ; la justesse de la détection n'est pas mesurée |
| Énergie 1–10 | ✅ | Heuristique (niveau + densité), pas un standard |
| Volume LUFS + alerte d'écart | 🧪 / ✅ | Norme BS.1770 testée sur un signal de référence ; alerte vue dans le tableau |
| Découpage en sections | ✅ / ❓ | S'affiche ; heuristique sur le niveau sonore, voir limites |
| Détection de doublons | ✅ | **Signature approximative**, pas Chromaprint (voir limites) |
| Tableau, tri, filtres, édition | ✅ | |
| Roue Camelot + « compatibles avec la sélection » | ✅ | Filtre vu en test navigateur (6 → 4 morceaux). Le clic direct sur un secteur de la roue n'a pas été joué. |
| Pré-écoute avec cues | ✅ / ❓ | Le lecteur démarre et la position avance (Chrome headless, son coupé). Je ne l'ai pas *écouté* : la justesse du saut sur un cue n'est pas vérifiée à l'oreille. |
| Cues auto (hot A–H colorés, memory, boucles) | ✅ / 🧪 | Générés et visibles ; fusion qui n'écrase jamais les cues manuels testée |
| Écran de validation des cues | ✅ / ❓ | Renommer (marqué « manuel ») et supprimer testés ; déplacer / ajouter un hot cue non exercés |
| Ordre de passage (graphe + glouton + 2-opt) | ✅ / 🧪 | Testé ; vu sur 24 morceaux |
| Badges, point de mix, type, mashup, morceau pont | ✅ / 🧪 | |
| Glisser-déposer dans le set | ✅ | L'ordre change ; le set est maintenant enregistré automatiquement |
| **Export `rekordbox.xml`** | 🧪 / ❓ | Structure conforme à la spec officielle et aller-retour (génération → relecture) testé. **Jamais importé dans Rekordbox.** |
| Import d'un `rekordbox.xml` existant + fusion | ✅ / ❓ | Testé dans l'interface avec le XML que CrateKey vient d'exporter (6/6 reconnus). **Pas essayé avec un XML issu d'un vrai Rekordbox.** |
| Export M3U8, copie renommée, tags MP3, PDF | ✅ / ❓ | M3U8 (6 entrées), copie renommée (6 fichiers, simulation sans écriture) et tags MP3 (BPM, tonalité, commentaire relus avec `music-metadata`) vus fonctionner **sur des copies**. Le PDF est un PDF valide ; sa mise en page n'a pas été regardée. |
| Profils de platines, vérifs de chemins, espace, FAT32/exFAT | ❓ | Les profils sont **indicatifs** : à vérifier dans la fiche de ta platine |
| Comparaison de deux clés | ✅ / ❓ | Le compte (à copier / modifiés / absents) s'affiche ; pas essayé sur une vraie clé |
| Historique des sets joués + alerte de rejeu | ✅ | « Marquer comme joué » enregistre ; l'alerte réapparaît pour le même lieu (casse ignorée) et pas pour un autre lieu |

**À faire en premier si tu l'essaies :** importer `sample/rekordbox.xml` dans Rekordbox, vérifier que la grille et les hot cues tombent au bon endroit, et nous dire ce qui coince. C'est le test qui compte.

## Limites connues

- **BPM** : sur du tekno / hardtribe, le tempo peut sortir à la **moitié** (90 au lieu de 180) : Essentia est parfois très sûr de lui à tort. CrateKey marque ces cas « à vérifier » (le double colle presque aussi bien aux attaques) mais ne tranche pas : utilise ×2. Très bon sur la techno à tempo fixe. Un morceau sans batterie franche (parlé, ambient) ou à tempo variable sera signalé « à vérifier ». Les demi-/double-tempos (ex. 90 ↔ 180) peuvent être ambigus : utilise ×2 / ÷2.
- **Premier temps de la mesure** (« temps fort ») : deviné d'après les attaques ; peut tomber une mesure à côté (corrigeable avec « Temps 1 ici »).
- **Tonalité** : peut hésiter sur les morceaux très percussifs ou atonaux ; la confiance est affichée.
- **Sections** (intro / montée / drop / breakdown / outro) : déduites du **niveau sonore** par blocs de 4 ou 8 mesures. C'est une aide, pas une vérité : sur un morceau de 10 minutes qui alterne beaucoup, tu auras beaucoup de découpes.
- **Doublons** : la détection compare une signature du niveau sonore. Elle retrouve un même morceau renommé ou ré-encodé, **pas un remix ni un morceau fortement rogné**. Chromaprint (WASM), demandé au départ, n'est pas intégré.
- **Formats** : MP3, WAV 16 et 24 bits, et AIFF PCM 16/24/32 bits ont été importés pour de vrai (l'AIFF passe par un décodeur intégré, car Chrome ne le lit pas ; l'AIFF-C compressé est refusé avec un message clair). **FLAC et M4A/ALAC n'ont pas été essayés** (pas de fichier de test) : ils dépendent du décodeur du navigateur.
- **Lecture des tags** : on utilise `music-metadata` (le successeur maintenu de `music-metadata-browser`).
- **Tags** : l'écriture ne gère que les **MP3** (les autres formats sont ignorés, pas modifiés).
- **Chemins** : pour que les `Location` du XML et la pré-écoute soient justes, **importe par dossier** (le serveur local connaît alors les vrais chemins). Les fichiers glissés n'ont que leur nom : renseigne le « dossier racine » dans l'écran Import.
- **Couleurs et numérotation des cues** : le PDF officiel fixe les noms de balises et d'attributs mais pas les valeurs (`Type`, `Num`, `Rating`, `Colour`). Nous suivons les conventions des exports réels de Rekordbox (cue = `Type 0`, boucle = `Type 4`, hot cue `Num 0–7`, memory cue `Num -1`) : c'est justement ce que le test dans Rekordbox doit confirmer.

## Sous le capot

- Next.js (App Router) + React + TypeScript strict + Tailwind, tests Vitest (67 tests).
- `lib/analysis` (BPM, grille, tonalité, énergie, LUFS), `lib/structure`, `lib/cues`, `lib/camelot`, `lib/sequencer`, `lib/rekordbox` (écriture + lecture XML), `lib/export`, `lib/devices`, `lib/storage`.
- L'analyse se fait **dans le navigateur**, dans un pool de Web Workers. essentia.js donne une première estimation du tempo, qu'on **affine** ensuite (recherche du tempo et de la phase qui collent le mieux aux attaques, précision < 0,01 BPM et ≈ 3 ms) car l'estimation brute est quantifiée (±1,5 %).
- Détail de l'architecture : [`ARCHITECTURE.md`](ARCHITECTURE.md). Modèles de données : [`lib/models.ts`](lib/models.ts).

## Mode en ligne (hébergé) : comptes depuis la v0.6.0

Avec `NEXT_PUBLIC_CRATEKEY_MODE=hosted` (au build), le serveur ne lit **jamais** le disque : l'import passe par « Choisir un dossier » / glisser-déposer dans le navigateur, l'écoute se fait depuis les fichiers locaux (URL `blob:`), et l'export XML est **téléchargé** par le navigateur (le serveur n'écrit aucun fichier de l'utilisateur ; `/api/export`, `/api/files`, `/api/scan`, `/api/audio` répondent 404).

| Fonction en ligne | État |
|---|---|
| Inscription sur **code d'invitation** (`CRATEKEY_INVITE_CODE`), e-mail + mot de passe (10 caractères minimum) | ✅ vu en navigateur et par un test serveur |
| Connexion / déconnexion, session = cookie signé 30 jours (`HttpOnly`, `SameSite=Lax`, `Secure`) | ✅ vu |
| Données **par utilisateur** (`data/users/<id>/`), un utilisateur ne voit jamais celles d'un autre | ✅ 53 tests + test de bout en bout |
| Import, analyse, bibliothèque conservée après rechargement et reconnexion, export XML téléchargé | ✅ vu dans Chrome (2 morceaux) |
| **Panneau d'administration** (`/admin`, v0.7.0) : comptes et stats, suspendre/réactiver/supprimer, limites par compte, santé du serveur et date des sauvegardes, journal d'activité | ✅ vu en navigateur et par tests sur le build « comme Docker » ; ❓ lecture réelle du dossier des sauvegardes sur le VPS non vue |
| Case « Chemin complet de ton dossier de musique » (Import, v0.7.1) : exemple marqué « Exemple », contour rouge si vide | 🧪 type-check seulement ; rendu **non vu** dans un navigateur |
| Export du XML refusé tant qu'un morceau n'a pas de chemin complet (v0.7.2) ; chemins relatifs complétés avec le dossier saisi | 🧪 testé (71 tests + smoke) ; message à l'écran **non vu** ; depuis v0.11.2 un chemin complet mais faux est détecté (voir ligne suivante) |
| Guide Rekordbox : rappel du chemin des MP3 et dépannage de l'erreur « le fichier n'existe pas » (v0.7.3) | 🧪 build et tests verts ; page **non vue** dans un navigateur |
| Limite d'essais de connexion (10 échecs / 15 min par adresse) | 🧪 testé, mémoire du processus (remise à zéro au redémarrage) |
| Suppression de son compte depuis « Mon compte » (v0.8.7) | ✅ vue en navigateur (dossier et compte effacés) ; ❓ copie dans les sauvegardes jusqu'à 14 jours ; pas sur l'adresse publique |
| Mot de passe oublié (v0.9.0) : lien par e-mail, valable 1 h, usage unique | 🧪 testé (103 tests + smoke 49/49 : jeton, expiration, usage unique, sessions révoquées, plafond, réponse neutre) ; ❓ **aucun vrai e-mail envoyé** (clé Brevo non encore posée sur le serveur) ; écran **non vu** dans un navigateur |
| Importer une liste de lecture .m3u/.m3u8 (v0.9.1, v0.9.2) : devient un set ; les morceaux absents de la bibliothèque deviennent des **fiches sans audio** (titre, artiste, durée de la liste ; pas de BPM ni de tonalité) | 🧪 testé (tests + smoke 49/49) ; bouton **non vu** dans un navigateur ; ❌ pas d'import Rekordbox XML ni Spotify/YouTube ; fiche et fichier réel importé plus tard = 2 morceaux (pas de fusion) ; export XML Rekordbox avec ces fiches non essayé |
| Lecteur de musique (v0.9.3) : barre en bas, lecture/pause, précédent/suivant, position, volume, aléatoire, répétition, file d'attente, enchaînement automatique, touches multimédia ; lancé depuis Bibliothèque (▶) et Set (« ▶ Écouter ») | ✅ lecture, enchaînement automatique et file **vus dans Chrome** (mode local, 3 MP3) ; ❓ aléatoire, répétition, volume, précédent **non essayés** ; rendu téléphone **non vu** ; ❌ pas de fondu enchaîné, égaliseur ni visualiseur (idées de Localify) ; en ligne : seulement après « Relier ma musique » |
| Lancer en local par double-clic (v0.9.4) : `lancer-local.bat` + raccourci « CrateKey » sur le Bureau, page sur `http://localhost:3100`, sans compte | ✅ `.bat` lancé : build, page 200, bibliothèque chargée ; ❓ double-clic sur le raccourci du Bureau non fait |
| Télécharger mes données en JSON (v0.8.9) | ✅ vu en navigateur (fichier valide, sans mot de passe) ; ❌ pas de rechargement du fichier dans un compte |
| « Mot de passe oublié », e-mails | ❌ pas fait (il faut brancher l'envoi d'e-mails) |
| Quotas par utilisateur (morceaux : 3000, espace : 300 Mo par défaut, réglables par compte) | ✅ testés (refus 413 vu) |
| Page « Guide Rekordbox » (`/guide`, v0.6.1) | ✅ affichée (bureau et mobile) / ❓ exactitude des menus de Rekordbox non vérifiée |
| Pied de page avec la version de l'application (v0.8.0) | ✅ vu en navigateur (connexion, application, export) ; ❓ pas encore vu sur l'adresse publique |
| **Site de présentation** à la racine pour les visiteurs (v0.8.2), `robots.txt`, `sitemap.xml` | ✅ affiché et testé (même sans JavaScript) ; ❓ texte à relire par le propriétaire, pas encore vu sur l'adresse publique |
| Pages légales publiques (`/cgu`, `/confidentialite`, `/mentions-legales`, v0.8.1) | 🧪 affichées et testées ; ❓ **brouillons non relus**, champs éditeur à compléter dans `lib/legal.ts` |
| Déconnexion sur mobile (v0.8.3) | ✅ corrigée, vue à 390 px dans un navigateur de bureau ; ❓ pas essayée sur un vrai téléphone |
| Compatibilité Mac (v0.8.5) : chemins `/Users/…`, `~`, noms accentués, guide | 🧪 testée (tests + Chrome qui se déclare Mac) ; ❓ **jamais sur un vrai Mac**, ni Safari, ni Rekordbox Mac |
| Page « Mon compte » : changer son mot de passe (v0.8.6), autres sessions fermées | ✅ vu en navigateur avec deux appareils ; ❓ pas sur l'adresse publique |
| Firefox / Safari | ❓ non essayés |
| Listes auto (v0.9.5) : listes proposées par artiste, genre, tempo, tonalité, énergie, dossier, « Montée en énergie » ; écouter ou créer un set en un clic | ✅ 7 tests ; page vue dans Chrome (45 listes pour 201 morceaux) ; ❓ « Créer le set », « Tout créer », « ▶ Écouter » non essayés ; vitesse à 17 000+ morceaux jamais mesurée |
| Stockage par lots de 200 + envoi incrémental + chargement par pages (v0.9.6), migration automatique de l'ancien `library.json` (gardé en `.migre.bak`) | ✅ 123 tests + smoke 49/49 ; migration et enregistrement d'un seul morceau **vus** dans Chrome (201 morceaux) ; ❓ import réel de 17 000 morceaux non essayé ; l'export du compte ne tiendra pas à 100 000 |
| Design verre dépoli (v0.9.7), tableau de la Bibliothèque aligné | ✅ vu dans Chrome sur Accueil, Listes auto, Bibliothèque (bureau) ; ❓ téléphone et autres pages non regardés ; contrastes non mesurés |
| Listes virtualisées + import sans coût quadratique (v0.9.8) | ✅ 10 tests ; **mesuré dans Chrome à 17 000 morceaux factices** : 841 éléments dans la page, défilement 46 ms, recherche ≈ 70 ms, chargement ≈ 5,5 s ; ❓ import réel (analyse audio) de 17 000 non essayé ; 100 000 non mesuré |
| Importer ma collection Rekordbox (v0.10.0) : morceaux en fiches sans audio, playlists en sets | ✅ 8 tests ; vu dans Chrome avec un petit XML (419 → 421 morceaux, set créé) ; ❓ vrai export Rekordbox non essayé ; BPM/tonalité du XML dans `tagBpm`/`tagKey`, pas d'analyse |
| Générateur de set (v0.10.1) : durée, forme de la soirée, BPM, genres | ✅ 9 tests ; vu dans Chrome (set de 88 min, 15 morceaux) ; ❓ qualité musicale à juger à l'écoute ; choix glouton |
| Préparer ma clé USB (v0.10.2) : jauge, FAT32/exFAT, morceaux qui ne tiennent pas, contrôles « avant de partir » | ✅ 11 tests ; vu dans Chrome sur 419 morceaux (jauge, 26 doublons signalés) ; ❓ vraie clé et vrai Rekordbox non essayés |
| Nouveau look D (v0.11.0) : graphite + verre discret + orange unique, barre du haut, lecteur refait | ✅ vu dans Chrome (bureau) ; téléphone : accueil et Set sans défilement horizontal ; ❓ Listes auto, Export, Import, Guide, Compte, Connexion, Admin : couleurs appliquées mais mise en page **pas retravaillée** ni regardée |
| Bibliothèque version D (v0.11.1) : deck (BPM, tonalité, onde RGB, repères, anneau), tableau dense, arbre de filtres, panneau Outils | ✅ vue dans Chrome 1920 px (26 840 morceaux) et **en vrai Chrome 390 px** (16 lignes dans la page, aucun défilement horizontal, ▶/✕ 34 px) ; ❓ son non entendu ; tableau mobile non jugé à l'œil ; liens des sets vers `/set` sans sélection |
| Export XML bloqué si un fichier n'existe pas ; « Vérifier les chemins » et « Retrouver mes fichiers » (v0.11.2) | 🧪 testé (165 tests) et essayé en lecture seule sur la vraie bibliothèque : 19 914 des 20 559 morceaux introuvables retrouvés dans `F:/music` ; ❓ écran **pas vu dans Chrome** ; ❓ XML corrigé **jamais importé dans Rekordbox** ni exporté vers la clé |
| Suivi de l'export : barre de progression, fenêtre Réussi/Échec, bouton « Ignorer » les fichiers introuvables (v0.11.3) | 🧪 compilé, 165 tests (aucun test d'interface) ; propriétaire : « ça a l'air de fonctionner » ; ❓ **pas vu par moi dans Chrome** ; ❓ import dans Rekordbox et export vers la clé : résultat non communiqué |
| Application native C++ (`native/`, v0.12.5) : cœur + SQLite + dossiers + export XML + interface réelle + **lecteur audio** | ✅ testé (Catch2 Release, 266 vérifications) ; ✅ **écran Export** : export par le cœur C++ avec suivi et « Ignorer » (vu, après un clic du propriétaire) ; ✅ **sets** (`/api/sets`, 23 sets repris à l'identique, chargés dans la fenêtre) ; ✅ **page Paramètres** (dossiers multi-disques, en ligne / hors ligne) **vue** ; ✅ lecture d'un `rekordbox.xml` en C++ (pugixml) : 1 008 morceaux d'un vrai export relus ; ✅ **vu** : Bibliothèque (27 260 morceaux) et lecteur qui joue (0:19 / 6:13) dans la fenêtre native ; ✅ `/api/audio` testé sur un vrai fichier (Range, refus hors dossiers) ; ❓ **le son n'a pas été entendu** ; ⛔ copie renommée / tags MP3, Import par dossier, bouton « Parcourir » **pas encore branchés** ; ❓ XML natif jamais importé dans Rekordbox |

**Site en ligne ARRÊTÉ le 25/11/2026 sur décision du propriétaire (tout se fait en local pour l'instant ; `https://cratekey.julioju.com` répond 502, données du serveur intactes). Redémarrage : `cd ~/cratekey && docker compose start`. Avant : en ligne depuis le 15/11/2026 sur `https://cratekey.julioju.com`** (HTTPS et santé vus ; inscription/import sur l'adresse publique pas encore essayés). Déploiement sur le VPS : `Dockerfile`, `docker-compose.yml`, `deploy.sh`, `backup.sh`, `deploy/cratekey.caddy` ; secrets dans `.env` **sur le serveur** (modèle : `.env.example`). Mise à jour : `cd ~/cratekey && ./deploy.sh`. Test de bout en bout du mode en ligne : `node scripts/smoke-hosted.mjs <dossier du serveur standalone>`.

## Et ensuite ? Version payante

Les comptes minimaux existent depuis la v0.6.0 (bêta gratuite sur invitation, fichiers JSON, pas de Supabase). Un service avec abonnement reste à l'étude : voir [`docs/SAAS.md`](docs/SAAS.md) (le problème des chemins de fichiers, les trois voies possibles, une pile recommandée, des offres de départ, les points juridiques et les décisions à prendre). Paiement : rien d'implémenté. Décisions : service 100 % en ligne, nom CrateKey définitif, pas d'entreprise tant que la demande n'est pas validée ([`docs/VALIDATION.md`](docs/VALIDATION.md)).

## Données

Tout est dans `data/` (en ligne : `data/users/<id>/` + `data/users.json` pour les comptes) : `library.json`, `analysis-cache.json`, `history.json`, `settings.json`, `sets/*.json`, `exports/`. Tu peux les sauvegarder ou les supprimer à la main.

## Scripts utiles

```bash
npx tsx scripts/analyze-folder.mts "chemin/du/dossier" sortie.json   # analyse en ligne de commande (même algo)
npx tsx scripts/make-sample.mts                                       # régénère sample/rekordbox.xml
```
