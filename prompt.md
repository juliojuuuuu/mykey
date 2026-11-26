# Projet : "CrateKey" — préparateur de clés USB DJ compatible Rekordbox

## Contexte
Je suis DJ. Je veux une app web auto-hébergée pour préparer mes clés USB.
Je dépose plusieurs morceaux. L'app les analyse (BPM, tonalité, énergie, structure)
et propose un ordre de passage cohérent pour mixer. Elle place les cues et génère
un fichier rekordbox.xml que j'importe dans Rekordbox. C'est Rekordbox qui exporte
ensuite vers la clé USB.

## Stack imposée
- Next.js (App Router) + React + TypeScript strict
- Tailwind CSS
- Stockage : fichiers JSON locaux (pas de base de données, pas de cloud)
- Analyse audio côté navigateur (Web Audio API + essentia.js en WebAssembly),
  dans des Web Workers pour ne pas bloquer l'interface
- Aucun fichier audio envoyé vers un service externe

## 1. Import
- Glisser-déposer de plusieurs fichiers (MP3, WAV, FLAC, AIFF, M4A/ALAC)
- Lecture des tags existants (titre, artiste, genre, BPM, tonalité) avec music-metadata-browser
- File d'analyse avec progression par morceau
- Cache des analyses dans `/data/analysis-cache.json`, indexé par empreinte
  (SHA-1 du premier Mo + taille du fichier) : un morceau déjà vu n'est pas réanalysé
- Détection des doublons par empreinte audio (Chromaprint en WASM), même si le nom
  de fichier est différent

## 2. Analyse de chaque morceau
- BPM (au 0,1 près) avec détection des erreurs ×2 / ÷2 et correction manuelle
- Grille de tempo : position du premier temps, temps forts, gestion du tempo variable
- Tonalité en notation classique et en Camelot (ex. "A minor" / "8A")
- Énergie de 1 à 10 (RMS + densité spectrale)
- Volume en LUFS, avec alerte quand un morceau s'écarte trop de la moyenne
- Découpage en sections (intro / montée / drop / breakdown / outro),
  aligné sur les phrases de 8/16/32 temps
- Indice de confiance pour le BPM et la tonalité ; morceau signalé "à vérifier"
  si la confiance est faible
- Mini forme d'onde avec les sections colorées

## 3. Bibliothèque
- Tableau triable et filtrable : titre, artiste, BPM, Camelot, énergie, LUFS, durée, genre
- Édition directe de chaque champ, y compris déplacer la grille et les cues
- Lecteur de pré-écoute avec affichage des cues
- Roue Camelot cliquable : affiche les morceaux compatibles avec le morceau sélectionné
- Import d'un rekordbox.xml existant (ma collection actuelle) pour repérer les doublons
  et reprendre mes cues déjà posés (fusion qui n'écrase jamais mes cues manuels)

## 4. Cues automatiques
- Hot cues A à H (8 maximum) placés sur les sections détectées, avec une couleur fixe
  par type : intro = bleu, montée = jaune, drop = rouge, breakdown = vert, outro = violet
- Memory cues tous les 16 ou 32 temps (réglable)
- Boucles enregistrées sur l'intro et l'outro (8 ou 16 temps, réglable)
- Écran de validation où je peux déplacer, renommer ou supprimer chaque cue avant export

## 5. Ordre de passage
Règles réglables :
- Compatibilité harmonique Camelot : même clé, ±1 sur la roue, passage A↔B au même
  numéro, et en option le "energy boost" (+2)
- Écart de BPM maximal entre deux morceaux (±6 % par défaut)
- Courbe d'énergie : montée progressive, vague (montée, pic, descente), plateau,
  ou personnalisée (petit graphique à points déplaçables)
- Durée cible du set
- Morceaux d'ouverture et de clôture épinglables
- Algorithme : graphe dont les arêtes ont un coût pondéré (harmonie, BPM, énergie,
  structure), parcours glouton amélioré par 2-opt

Pour chaque transition :
- Badge vert, orange ou rouge avec la raison (ex. "8A → 9A ✓ | 124 → 126 BPM ✓")
- Point de mix conseillé : à quel temps lancer le morceau B pour que les phrases
  tombent ensemble
- Type de transition suggéré : échange des basses, coupure avec écho, mix long, cut
- Compatibilité mashup : les deux morceaux peuvent-ils être joués en même temps ?
- Si deux morceaux sont incompatibles, recherche dans ma bibliothèque d'un
  "morceau de transition" qui fait le lien

Réordonnancement manuel par glisser-déposer, avec recalcul des badges en direct.

## 6. Export Rekordbox (prioritaire)
Méthode : l'app génère un fichier `rekordbox.xml` que j'importe dans Rekordbox
(Préférences > Avancé > Base de données > rekordbox xml). Rekordbox exporte
ensuite vers la clé USB.
Ne PAS écrire directement les fichiers d'export de la clé (export.pdb / ANLZ) :
ce format n'est pas documenté officiellement et la clé risque d'être illisible
sur les platines.
Avant de coder l'export, vérifie la spécification officielle du "rekordbox XML format"
publiée par AlphaTheta/Pioneer DJ et respecte-la exactement (noms des balises
et attributs, types, numérotation des cues).

Contenu du XML :
- COLLECTION avec chaque morceau : Name, Artist, Genre, TotalTime, AverageBpm,
  Tonality, Rating, Colour, Comments (format "8A | E7 | 124"), Location en URI file://
  encodée
- Balises TEMPO pour la grille, compatibles tempo variable
- Balises POSITION_MARK pour les hot cues (avec couleurs RGB), les memory cues
  et les boucles
- Couleur du morceau selon l'énergie (1–3 froid … 8–10 chaud)
- PLAYLISTS : arborescence de dossiers et de playlists :
  - `/SETS/2026-11-20_Soiree` (ordre de passage)
  - `/BPM/120-125`, `/BPM/125-130`…
  - `/KEY/8A`, `/KEY/9A`…
  - `/ENERGIE/Chaud`, `/ENERGIE/Calme`…

Autres exports :
- Dossier de fichiers renommés selon un modèle réglable :
  `{n:02} - {artist} - {title} [{bpm} {camelot}]`
- Écriture optionnelle du BPM, de la tonalité et du commentaire dans les tags des fichiers
- Playlist M3U8 (chemins relatifs) en secours
- Fiche du set imprimable (PDF) : ordre, BPM, Camelot, énergie, temps cumulé, points de mix

## 7. Sécurité avant la soirée
- Profil de platine (CDJ-2000NXS2, CDJ-3000, XDJ-RX3, XDJ-XZ…) : vérification des
  formats et fréquences d'échantillonnage supportés, liste des fichiers posant problème
- Vérification des chemins trop longs, des caractères interdits et de l'espace nécessaire
- Rappel : clé formatée en FAT32 ou exFAT selon la platine
- Comparaison entre deux versions d'une clé pour ne copier que les nouveautés
- Historique des sets joués (lieu, date) avec alerte si je rejoue les mêmes titres
  au même endroit

## 8. Sauvegarde
- Sets enregistrés dans `/data/sets/*.json`
- Historique dans `/data/history.json`
- Profils de platines et réglages dans `/data/settings.json`

## Interface
- Thème sombre façon logiciel DJ, couleurs de la roue Camelot standard
- Quatre écrans : Import / Bibliothèque / Set (ordre + transitions) / Export
- Utilisable sur ordinateur en priorité, consultable sur tablette

## Livrables
1. L'arborescence du projet
2. Le code complet en modules : `lib/analysis`, `lib/structure`, `lib/cues`,
   `lib/camelot`, `lib/sequencer`, `lib/rekordbox`, `lib/export`, `lib/devices`
3. Des tests Vitest pour : la logique Camelot, l'algorithme d'ordre, la génération XML,
   un aller-retour XML (génération → relecture → comparaison) et la fusion des cues
4. Un fichier `sample/rekordbox.xml` d'exemple à importer dans Rekordbox pour valider à la main
5. Un README : installation, lancement, procédure d'import dans Rekordbox,
   limites connues de la détection BPM, tonalité et sections

## Méthode de travail
1. Présente d'abord le plan d'architecture et les modèles TypeScript
   (Track, Analysis, Beatgrid, Section, Cue, Set, Transition, ExportOptions, DeviceProfile),
   puis attends ma validation.
2. Avance étape par étape, en t'arrêtant à la fin de chacune pour que je teste :
   analyse → bibliothèque → cues → ordre de passage → export Rekordbox → sécurité.
3. Priorité absolue : un XML que Rekordbox importe sans erreur, avec la grille
   et les hot cues bien placés.