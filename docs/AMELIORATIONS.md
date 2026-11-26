# CrateKey : guide d'amélioration (25/11/2026)

Idées classées par ordre de priorité, à partir de l'état réel du projet (v0.9.7, usage 100 % local, objectif 17 000 puis 100 000 morceaux).
Légende : **Effort** S (≤ 1 version) · M (2 à 3) · L (chantier) — **Gain** : ★ à ★★★.

---

## 0. À faire d'abord : ce qui peut casser avec ta vraie musique

| # | Idée | Pourquoi | Effort | Gain |
|---|------|----------|--------|------|
| 0.1 | **Listes virtualisées** (Bibliothèque, Listes auto, Set, file du lecteur) | Aujourd'hui tout est affiché : 17 000 lignes = écran qui rame. On n'affiche que ce qu'on voit. | M | ★★★ |
| 0.2 | **Corriger `upsertTracks`** (reconstruit un index de tout le tableau à chaque appel : coût quadratique pendant l'import) | Probable goulot à 17 000+ morceaux. | S | ★★★ |
| 0.3 | **Import robuste** : reprise après fermeture, file persistante, « ignorer ce qui est déjà analysé » sur tout un dossier, pause/reprise, temps restant | Un import de 17 000 dure des heures : il ne doit pas être perdu si l'onglet se ferme. | M | ★★★ |
| 0.4 | **Mesurer pour de vrai** : script qui fabrique 17 000 / 100 000 fiches factices et chronomètre chargement, tri, filtre, listes auto | Sans chiffres on devine. | S | ★★ |
| 0.5 | **Export du compte / Rekordbox sans tout charger en mémoire** (flux, par lots) | Ne tient pas à 100 000 morceaux. | M | ★★ |
| 0.6 | **Sauvegarde et restauration locales** (bouton « Sauvegarder ma bibliothèque » → zip daté, « Restaurer ») | Ta bibliothèque vaut des heures de calcul. | S | ★★★ |
| 0.7 | **Message clair quand une écriture est refusée** (aujourd'hui seulement `console.warn`) | Sinon on croit que c'est enregistré. | S | ★★ |

## 1. Fiabilité de l'analyse (le cœur du produit)

| # | Idée | Effort | Gain |
|---|------|--------|------|
| 1.1 | **Mesurer BPM et tonalité contre une vérité terrain** (50 morceaux dont tu connais le BPM/la clé, rapport de précision) | S | ★★★ |
| 1.2 | **Essayer FLAC et M4A/ALAC** (aucun fichier de test à ce jour) | S | ★★ |
| 1.3 | **Détection de doublons par empreinte audio (Chromaprint)** : même morceau en deux qualités ou deux noms | M | ★★★ |
| 1.4 | **Vraie validation Rekordbox** : importer `sample/rekordbox.xml` dans un vrai Rekordbox et noter ce qui est faux (grille, hot cues) | S | ★★★ |
| 1.5 | **Rapport de santé de la bibliothèque** : morceaux sans titre/artiste, très courts, silencieux, volumes très différents, BPM incohérents avec le tag | M | ★★ |
| 1.6 | **Correction en masse** : « ×2 / ÷2 le BPM de toute la sélection », « renommer artiste », « fixer le genre » | M | ★★ |
| 1.7 | **Lire les pochettes** (ID3/FLAC) et les afficher dans lecteur, listes et set | S | ★★ |

## 2. Le lecteur (idées reprises de Localify)

| # | Idée | Effort | Gain |
|---|------|--------|------|
| 2.1 | **Fondu enchaîné** entre morceaux (2 à 12 s) | M | ★★ |
| 2.2 | **Aperçu de la transition d'un set** : écouter la sortie de A mélangée à l'entrée de B au point de mix proposé | M | ★★★ |
| 2.3 | **Forme d'onde dans la barre du lecteur** + clic pour avancer + marqueurs des cues | M | ★★ |
| 2.4 | **Raccourcis clavier** (espace = lecture, flèches = ±10 s, N/P = suivant/précédent) + aide `?` | S | ★★ |
| 2.5 | **Reprise au redémarrage** (dernier morceau, position, file) | S | ★★ |
| 2.6 | **Égaliseur**, **visualiseur**, **minuteur de sommeil**, **mini-lecteur flottant (PiP)** | M | ★ |
| 2.7 | **File d'attente modifiable** (glisser, « jouer ensuite », « ajouter à la file ») depuis la Bibliothèque | S | ★★ |
| 2.8 | **Un seul lecteur** : fusionner le lecteur de pré-écoute de la Bibliothèque (avec cues) et la barre du bas | S | ★★ |

## 3. Listes et sets plus intelligents

| # | Idée | Effort | Gain |
|---|------|--------|------|
| 3.1 | **Listes « compatibles avec ce morceau »** (clic droit sur un morceau → harmonie + BPM proches) | S | ★★★ |
| 3.2 | **Listes par ambiance** calculées (énergie, tempo, tonalité mineure/majeure) : « chill », « warm-up », « peak time » | M | ★★ |
| 3.3 | **Listes intelligentes enregistrées** (règles : « BPM 170-180 ET énergie ≥ 7 ET genre rap ») qui se mettent à jour toutes seules | M | ★★★ |
| 3.4 | **Générateur de set à partir d'une durée et d'une courbe** (« 2 h, départ calme, pic à 1 h ») | M | ★★★ |
| 3.5 | **Dossiers de sets / étiquettes** pour s'y retrouver à 200 sets | S | ★★ |
| 3.6 | **Historique des morceaux joués**, alertes « déjà joué à ce lieu » (déjà prévu dans le code) visibles dans Listes auto | S | ★ |
| 3.7 | **Visualiser un set** : courbe d'énergie + roue Camelot des enchaînements + temps total | M | ★★ |
| 3.8 | **Export d'une liste directement en M3U8/XML** depuis Listes auto, sans passer par Set | S | ★★ |

## 4. Import / export

| # | Idée | Effort | Gain |
|---|------|--------|------|
| 4.1 | **Importer une playlist depuis un fichier texte / CSV** (Artiste - Titre) et la rattacher aux morceaux de la bibliothèque (déjà fait pour M3U) | S | ★★ |
| 4.2 | **Importer les playlists d'un `rekordbox.xml` existant** (récupérer tes listes actuelles) | M | ★★★ |
| 4.3 | **Importer Serato / Traktor / VirtualDJ** (collections existantes) | L | ★★ |
| 4.4 | **Écrire BPM/tonalité dans les tags** des fichiers (déjà prévu, à confirmer) | M | ★★ |
| 4.5 | **Préparation de la clé USB guidée** : calcul de la place, choix des listes, alerte si pas assez de place, vérification des fichiers | M | ★★★ |
| 4.6 | **Fiche de set en PDF/impression** (déjà en partie) : plus propre, avec le logo | S | ★ |

## 5. Interface et facilité (ta demande : que ce soit compréhensible)

| # | Idée | Effort | Gain |
|---|------|--------|------|
| 5.1 | **Visite guidée au premier lancement** (4 bulles : Importer → Listes auto → Set → Export) | S | ★★★ |
| 5.2 | **Accueil qui dit « quoi faire maintenant »** : un seul gros bouton selon l'état (rien d'importé → importer ; 66 à vérifier → les vérifier ; listes pas créées → les voir) | S | ★★★ |
| 5.3 | **Palette de commandes** (Ctrl+K : « aller à… », « créer un set… », « importer ») | M | ★★ |
| 5.4 | **Aide contextuelle** : infobulles claires sur BPM, Camelot, énergie, LUFS, « à vérifier » (pour quelqu'un qui n'est pas DJ) | S | ★★★ |
| 5.5 | **Annuler / rétablir** (Ctrl+Z) sur les corrections de la Bibliothèque | M | ★★ |
| 5.6 | **Vérifier tous les écrans après le design verre** : téléphone 390 px, contrastes mesurés (skill `julioju-contraste`), Import, Set, Export, Compte | S | ★★★ |
| 5.7 | **Thème clair** et choix de l'intensité du verre (ou « sans transparence ») | S | ★ |
| 5.8 | **Barre de progression globale** d'import visible partout (pas seulement sur la page Import) | S | ★★ |
| 5.9 | **Mode « DJ en soirée »** : très gros boutons, écran sombre, rien qui puisse casser | M | ★ |

## 6. Faire tourner tout chez toi, simplement

| # | Idée | Effort | Gain |
|---|------|--------|------|
| 6.1 | **Application de bureau** (Electron, comme le client de bureau de Localify) : une icône, pas de fenêtre noire, pas de build à chaque lancement | L | ★★★ |
| 6.2 | **Lanceur plus rapide** : ne reconstruire que si le code a changé (aujourd'hui build à chaque lancement) | S | ★★ |
| 6.3 | **Démarrage automatique** au logon (tâche planifiée locale) + arrêt propre | S | ★ |
| 6.4 | **Accès depuis le téléphone sur ta maison** (réseau local, protégé par mot de passe) pour écouter ta bibliothèque, comme Localify | M | ★★ |
| 6.5 | **Fusionner avec Localify** : un seul outil « bibliothèque + écoute + préparation de clé » (stockage commun) | L | ★★ |
| 6.6 | **Remettre le site en ligne** plus tard (avec le nouveau stockage) pour des testeurs | M | ★ |

## 7. Qualité du code (pour avancer vite sans casser)

| # | Idée | Effort | Gain |
|---|------|--------|------|
| 7.1 | **Test automatique de bout en bout** (Playwright) : importer 3 MP3, créer un set, écouter, exporter | M | ★★★ |
| 7.2 | **Réparer `npm run lint`** (`next lint` n'existe plus avec Next 16) | S | ★ |
| 7.3 | **Tests du lecteur** (file, aléatoire, répétition, morceau sans source) | S | ★★ |
| 7.4 | **Découper les gros fichiers** (`app/library/page.tsx` ≈ 200 lignes denses) | M | ★ |
| 7.5 | **Journal d'erreurs local** consultable depuis la page Aide (« copier le rapport ») | S | ★★ |

---

## Ordre conseillé (prochaines versions)

1. **v0.9.8** — Listes virtualisées + `upsertTracks` corrigé (0.1, 0.2) : indispensable avant les 17 000.
2. **v0.9.9** — Import robuste (reprise, pause, déjà-analysé) + sauvegarde/restauration (0.3, 0.6).
3. **v0.10.0** — Accueil « quoi faire maintenant » + visite guidée + infobulles (5.1, 5.2, 5.4) + passage de contrôle du design sur tous les écrans (5.6).
4. **v0.10.1** — « Compatibles avec ce morceau » + listes intelligentes enregistrées (3.1, 3.3).
5. **v0.10.2** — Vérité terrain BPM/tonalité + FLAC/M4A + import réel dans Rekordbox (1.1, 1.2, 1.4) : savoir si les chiffres sont justes.
6. **Ensuite** — Doublons Chromaprint (1.3), aperçu de transition (2.2), import des playlists Rekordbox (4.2), application de bureau (6.1).

## Décisions du propriétaire (25/11/2026)
- **Rekordbox** est l'outil de DJ. CrateKey sert à **préparer ET écouter**.
- **Tout est centralisé dans CrateKey. Localify est abandonné** (code non repris, seulement ses idées de lecteur). Films et séries : abandonnés.
- Tout tourne **en local** ; le site en ligne est arrêté.
- Conséquences : les points 2 (lecteur), 6.1 (application de bureau), 6.4 (écoute depuis le téléphone sur le réseau maison) et 4.2 (playlists Rekordbox) montent en priorité ; 4.3 (Serato/Traktor) et 6.5 (fusion avec Localify) sont **supprimés** ; 6.6 (remettre le site en ligne) reste « plus tard, si demandé ».

## À reprendre de Localify (idées, pas le code)
Fondu enchaîné 2 à 12 s · égaliseur · minuteur de sommeil · mini-lecteur flottant · paroles des tags · « radio depuis un titre » (morceaux proches) · reprise de la dernière écoute · installation comme application (PWA) · écoute depuis le téléphone sur le réseau maison.
