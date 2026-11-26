# MyKey

**MyKey** est une application Windows (un double-clic, pas de serveur, pas de navigateur) pour **gérer sa musique sur son PC, préparer des sets de DJ et les envoyer à Rekordbox**. Elle s'appelait CrateKey ; l'ancienne version web est archivée (`devia/archive/CrateKey`, et `docs/README-ancienne-version-web.md`).

Tout reste **sur ton ordinateur** : la musique n'est jamais envoyée sur internet.

---

## Démarrer en 5 minutes

1. **Lance `MyKey.exe`** (dossier `MyKey-beta-…` sur le Bureau). Rien à installer.
2. **Reprends tes données** de l'ancien CrateKey : ferme MyKey, double-clique sur `ImporterMesDonnees.bat`, appuie sur Entrée. Tes morceaux, analyses et sets sont copiés (rien n'est modifié dans l'ancien dossier ; tu peux relancer sans risque de doublon).
3. **Dis où est ta musique et comment tu la ranges** : onglet **Ma musique**, étape 1 → ajoute ton dossier → vérifie ce que MyKey a compris → **Appliquer l'organisation à ma bibliothèque**. Étape 2 : **Analyser** (un genre, ou tout le dossier).
4. **Explore** : *Bibliothèque* (recherche, tri, écoute), *Listes* (listes proposées), *Set* (crée un ordre de passage), *Export* (fichier pour Rekordbox), *Aide* (le guide pas à pas).

---

## Ranger sa musique : ce que MyKey comprend

MyKey ne se fie pas seulement aux étiquettes des fichiers (souvent fausses ou vides) : il **lit le chemin du fichier**, parce que c'est ton rangement qui fait foi. Il ne touche pas au disque pour ça, donc c'est instantané même avec 100 000 morceaux.

### L'organisation « Genre / Artiste (ou playlist) » (celle par défaut)

```
Ton dossier (celui que tu déclares)
├─ Rap                         ← le genre
│   ├─ eminem                  ← l'artiste
│   │   ├─ The Eminem Show     ← l'album
│   │   └─ sets / music / singles   ← un type de dossier (pas un album)
├─ Acide-Mental-tribe
│   ├─ Artist  (ou artist)     ← « conteneur » : l'artiste est le dossier d'après
│   │   └─ DrymK
│   └─ playlist                ← « conteneur » : le dossier d'après est une playlist
│       └─ bastien
└─ un morceau posé directement dans un genre : seulement le genre
```

Règles :

| Dans le chemin… | MyKey en fait… |
|---|---|
| 1er dossier sous ton dossier déclaré | le **genre** |
| `Artist` / `artist` / `Artists` / `Artiste(s)` | un conteneur : le dossier suivant est l'**artiste** |
| `playlist` / `playlists` | un conteneur : le dossier suivant est la **playlist** (pas un artiste) |
| tout autre dossier sous le genre | l'**artiste** |
| sous un artiste : `sets` / `music` / `singles` | un **type** (set de DJ, morceaux, singles) ; pour `sets`, le dossier d'après est le nom de la soirée, pas un album |
| sous un artiste : un autre dossier | l'**album** |
| morceau directement dans le dossier de l'artiste | rien de plus (pas d'album) |
| morceau directement dans un genre, ou dans ton dossier | le genre seul (ou rien) : il garde l'artiste de ses étiquettes |

Le genre et l'artiste lus **remplacent** ceux des étiquettes dans MyKey (les étiquettes d'origine sont gardées en réserve), sauf si **tu as corrigé** le genre ou l'artiste à la main : ta correction n'est jamais écrasée.

### Les autres organisations
Pour chaque dossier déclaré tu choisis : **Genre / Artiste (ou playlist)**, **Artiste / Album**, **Un dossier = une playlist**, ou **Ignorer les dossiers** (on garde les étiquettes). Plusieurs disques et plusieurs dossiers sont possibles ; si un morceau est sous deux dossiers déclarés, le plus précis gagne. Un disque débranché apparaît « Hors ligne » : rien n'est supprimé.

### Vérifier avant d'appliquer
Sous chaque dossier, MyKey affiche *« MyKey comprend : 22 genres · 117 artistes · 32 playlists · 605 albums »* et, dans « Voir ce qui est compris », les plus gros genres avec leurs plus gros artistes. Si ça ne correspond pas à ta façon de ranger, change l'organisation avant d'appliquer. Les morceaux ajoutés ensuite sont rangés automatiquement.

*(Mesuré sur la vraie bibliothèque du propriétaire, `F:\music\Telechager par moi` : 25 712 morceaux → 22 genres, 117 artistes, 32 playlists, 605 albums ; 523 morceaux posés à plat.)*

---

## Les écrans

- **Ma musique** : étape 1, tes **dossiers** (où ils sont, comment ils sont rangés, ce que MyKey en comprend) ; étape 2, l'**analyse** (tempo, tonalité, énergie) par genre ou par dossier, des morceaux déjà connus et des nouveaux fichiers ; en repli, les autres façons d'ajouter (fichiers, liste de lecture, collection `rekordbox.xml`).
- **Bibliothèque** : tous les morceaux, recherche, tri, filtres, lecteur, correction du BPM / de la tonalité / de l'énergie, repères (cues).
- **Listes** : listes proposées par artiste, **playlist de dossier**, genre, tempo, tonalité, énergie, dossier, parcours, « à corriger ».
- **Set** : crée un ordre de passage (durée, ambiance Montée / Vague / Plateau, BPM, style), avec une frise colorée par tonalité, le conseil de passage entre chaque morceau, et un point orange ou rouge pour les passages à surveiller. Les réglages techniques sont dans « Réglages avancés ».
- **Export** : un seul chemin (1. quoi exporter, 2. vérifier et exporter) avec **suivi** (barre, « Réussi » ou « Échec ») et « Ignorer » les fichiers introuvables ; « Retrouver mes fichiers » si tu as déplacé ta musique ; la préparation de la clé USB et la comparaison de clés sont repliées.
- **Aide** : le guide en neuf étapes, de ta musique à la clé USB.
- **Réglages** : où sont tes données, et **« Supprimer toutes mes données »** (vide la base de MyKey après confirmation écrite `SUPPRIMER` ; **tes fichiers de musique et tes exports ne sont jamais touchés**).

### Exporter vers Rekordbox
1. *Export* → **Exporter pour Rekordbox**. S'il manque des fichiers, une fenêtre le dit : *Retrouver mes fichiers* ou *Ignorer* ces morceaux.
2. Le fichier est écrit dans `%LOCALAPPDATA%\MyKey\exports\rekordbox.xml` (ou le chemin que tu saisis).
3. Dans Rekordbox : *Préférences → Avancé → Base de données → rekordbox xml*, puis importer. C'est Rekordbox qui exporte vers la clé.

---

## État réel (honnête)

| Fonction | État |
|---|---|
| Fenêtre native, interface, 27 260 morceaux, 23 sets repris à l'identique | ✅ vu |
| **Supprimer toutes mes données** (base seulement) | ✅ testé (310 vérifications, copie jetable : 27 260 → 0, musique intacte) ; ❓ le parcours complet dans la fenêtre n'a pas été vu par moi |
| Dossiers multi-disques, en ligne / hors ligne | ✅ vu |
| **Lecture de l'organisation des dossiers (genre / artiste / playlist / album)** | ✅ testée (19 tests + vrai chemin) ; ❓ l'écran « Ma musique » vu, mais « Appliquer l'organisation » **pas encore cliqué à la main** |
| Export `rekordbox.xml` par le cœur C++ (identique à l'ancien, suivi, « Ignorer ») | ✅ vu ; ❓ **ce fichier n'a pas encore été importé dans Rekordbox** (l'ancien, lui, l'a été) |
| Lecteur audio | ✅ la barre avance ; ❓ le son n'a pas été écouté par le développeur |
| **Analyse depuis « Ma musique »** (morceaux déjà connus sans analyse, par lots, sans changer leur identité) | ✅ vu sur une copie : 50 morceaux analysés, 27 260 morceaux inchangés (aucun doublon), 23 sets intacts ; ❓ analyse de nouveaux fichiers trouvés sur le disque non testée |
| **Interface repensée** (Accueil « prochaine étape », Ma musique, Export en un chemin, Aide, Réglages) | ✅ vue (captures) ; ❓ aucun parcours complet fait à la main |
| **Site de présentation open source** (`site/`) | ✅ vu en local (ordinateur et téléphone) ; ⛔ pas encore publié (dépôt public en cours de mise en place) ; ✅ licence AGPL-3.0 |
| Création de set et page Set refaite | ✅ vu (création de 16 morceaux en 1 clic) ; ❓ boutons Plus tôt / Épingler / Retirer / glisser non cliqués |
| Ordre de passage de 1 000+ morceaux | ✅ 1,7 s (avant : des minutes) ; qualité sur très grosses listes non jugée |
| Copie renommée, tags MP3 | ⛔ pas faits dans l'appli native (masqués) |
| Bouton « Parcourir » (choisir un dossier) | ⛔ pas fait : taper le chemin complet |
| Analyse de nouveaux morceaux dans l'appli native | ❓ non testée |
| Installateur, signature, autre PC que celui du développeur | ⛔ pas fait |

---

## Limites connues et dépannage

- **« Fichier introuvable » à l'export** : le chemin enregistré ne correspond plus à ta musique → *Export → Retrouver mes fichiers* (cherche par nom et taille dans un dossier), ou *Ignorer*.
- **La page semble figée** : un message « Calcul en cours » s'affiche pour les gros calculs (quelques secondes).
- **Tout remettre à zéro** : Réglages → « Supprimer toutes mes données » (ne touche ni ta musique ni l'archive).
- **Windows affiche un avertissement** : le programme n'est pas signé (version bêta).

---

## Le site du projet

Une page de présentation open source est dans `site/` (voir `site/README.md`) ; la contribution est expliquée dans `CONTRIBUTING.md`, la licence (AGPL-3.0) dans `docs/LICENCE.md`.

## Pour développer

```
site/          site de présentation du projet (statique)
native/        cœur C++ (CMake + vcpkg) : base SQLite, dossiers, export XML, lecteur, fenêtre WebView2
app/ components/ lib/   interface web (Next.js), construite en fichiers statiques pour la fenêtre
tests/         tests de l'interface (Vitest) ; native/tests : tests du cœur (Catch2)
versions/      un journal par version (vX.Y.Z.md) ; DEVLOG.md : décisions et reste à faire
docs/superpowers/   conception et plan de la version native
```

- Interface : `npx tsc --noEmit` ; `npx vitest run` ; `node scripts/build-static-native.mjs` (produit `native/web`).
- Cœur : `cmake -S native -B native/build -DCMAKE_TOOLCHAIN_FILE=C:/vcpkg/scripts/buildsystems/vcpkg.cmake` puis `cmake --build native/build --config Release` ; tests : `native/build/Release/ck_tests.exe`.
- Paquet bêta : `node scripts/package-native.mjs V5` → `native/dist/MyKey-beta-V3` (+ zip).
- Pièges de l'environnement (Windows) : écrire le C++ et les tests avec les outils d'édition, pas avec des commandes shell (les antislash sont réduits).

## Où sont les choses

- Données : `%LOCALAPPDATA%\MyKey\mykey.db` (une base SQLite) ; exports : `%LOCALAPPDATA%\MyKey\exports`.
- Ancienne version web : `devia\archive\CrateKey` (avec ses données d'origine).
- Dépôt : voir `DEVLOG.md` (un nouveau dépôt GitHub pour MyKey est à créer).
